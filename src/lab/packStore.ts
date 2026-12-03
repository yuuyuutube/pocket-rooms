/**
 * Browser side of structured furniture files: turning a validated report into drafts /
 * published items, and exporting one item (definition + every image it needs) as a ZIP
 * that imports back to the same furniture.
 */
import type { FurnitureCatalog } from '../data/catalog';
import { getAsset } from '../data/assets';
import { newId } from '../model/room';
import type { CollectionDef, CustomMaterial, FurnitureDefinition, ImageView, Rotation } from '../model/types';
import { importImageFile } from './imageIO';
import { newWork, saveDraft, ensureUserSeries, type Work } from './labStore';
import { replaceAssets, type ImportReport, type PackFile } from './packIO';
import { PACK_FORMAT_VERSION, PACK_KIND, slugify } from './brief';
import { zipStore, type ZipEntry } from './zip';
import { USER_SERIES } from './draft';

/** Picked / dropped files -> pack files (folder picks keep their relative path). */
export async function packFilesFrom(files: File[]): Promise<PackFile[]> {
  return Promise.all(files.map(async (f) => ({
    path: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name,
    data: new Uint8Array(await f.arrayBuffer()),
  })));
}

export interface CommitResult {
  drafts: number;
  published: number;
  failed: Array<{ name: string; message: string }>;
  first?: Work;
}

const EXT_TYPE: Record<string, string> = { png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg' };

/**
 * Imports the chosen items. Every image is decoded before it is stored; one bad item never
 * stops the others. New furniture becomes a draft (or is published when `publish` is on);
 * an id that already exists becomes a modification draft of it, so publishing goes through
 * the room usage check. Built-in ids get a fresh id.
 */
export async function commitImport(report: ImportReport, chosen: Set<number>, opts: { publish: boolean }, catalog: FurnitureCatalog,
  publishMaterial: (m: CustomMaterial) => Promise<void>): Promise<CommitResult> {
  const out: CommitResult = { drafts: 0, published: 0, failed: [] };
  const packSeries = new Map(report.collections.map((c) => [c.id, c]));
  const ensureSeries = async (id: string | undefined): Promise<string> => {
    if (!id || id === USER_SERIES.id) { await ensureUserSeries(catalog, USER_SERIES.id); return USER_SERIES.id; }
    if (catalog.collection(id)) return id;
    const c: CollectionDef | undefined = packSeries.get(id);
    if (c) { await catalog.saveCollection(c); return id; }
    await ensureUserSeries(catalog, USER_SERIES.id);
    return USER_SERIES.id;
  };
  for (const [i, item] of report.items.entries()) {
    if (!chosen.has(i) || !item.value) continue;
    try {
      const map = new Map<string, string>();
      for (const [key, f] of item.images) {
        const ext = f.path.split('.').pop()!.toLowerCase();
        const blob = new Blob([f.data as BlobPart], { type: EXT_TYPE[ext] ?? '' });
        map.set(key, (await importImageFile(Object.assign(blob, { name: f.path }))).assetId);
      }
      const now = Date.now();
      if (item.kind === 'furniture') {
        let def = replaceAssets(item.value as FurnitureDefinition, map);
        def = { ...def, updatedAt: now, collectionId: await ensureSeries(def.collectionId) };
        delete def.archived;
        if (item.duplicate === 'builtin') def = { ...def, id: newId('lab'), createdAt: now };
        if (item.duplicate === 'custom') {
          const w = await saveDraft({ ...newWork('furniture', def), publishedId: def.id });
          out.first ??= w;
          out.drafts++;
        } else if (opts.publish) {
          await catalog.publish(def);
          out.published++;
        } else {
          out.first ??= await saveDraft(newWork('furniture', def));
          out.drafts++;
        }
      } else {
        let m = replaceAssets(item.value as CustomMaterial, map);
        m = { ...m, updatedAt: now };
        if (item.duplicate === 'custom') {
          out.first ??= await saveDraft({ ...newWork(m.kind, m), publishedId: m.id });
          out.drafts++;
        } else if (opts.publish) {
          await publishMaterial(m);
          out.published++;
        } else {
          out.first ??= await saveDraft(newWork(m.kind, m));
          out.drafts++;
        }
      }
    } catch (e) {
      out.failed.push({ name: item.name || item.id, message: (e as Error).message || '匯入失敗' });
    }
  }
  return out;
}

const TYPE_EXT: Record<string, string> = { 'image/png': 'png', 'image/webp': 'webp', 'image/jpeg': 'jpg' };

/**
 * One furniture or material + every image it uses, as a structured furniture ZIP.
 * Processed images and their untouched originals are both included, so the item can be
 * edited again after import (crop, background removal) exactly as before.
 */
export async function exportItems(items: Array<FurnitureDefinition | CustomMaterial>, catalog: FurnitureCatalog): Promise<Uint8Array> {
  const files: ZipEntry[] = [];
  const paths = new Map<string, string>();
  const missing: string[] = [];
  const fileFor = async (assetId: string, name: string): Promise<string> => {
    const hit = paths.get(assetId);
    if (hit) return hit;
    const blob = await getAsset(assetId);
    if (!blob) { missing.push(assetId); return `missing/${assetId}`; }
    let path = `${name}.${TYPE_EXT[blob.type] ?? 'png'}`;
    for (let n = 2; files.some((f) => f.path === path); n++) path = `${name}-${n}.${TYPE_EXT[blob.type] ?? 'png'}`;
    files.push({ path, data: new Uint8Array(await blob.arrayBuffer()) });
    paths.set(assetId, path);
    return path;
  };
  const viewOut = async (v: ImageView, name: string) => {
    const o: Record<string, unknown> = { ...v };
    if (v.assetId) { delete o.assetId; o.file = await fileFor(v.assetId, `images/${name}`); }
    if (v.source) {
      const { original, ...rest } = v.source;
      o.source = { file: await fileFor(original, `originals/${name}`), ...rest };
    }
    return o;
  };
  const viewsOut = async (views: Partial<Record<Rotation, ImageView>> | undefined, name: string) => {
    if (!views) return undefined;
    const o: Record<string, unknown> = {};
    for (const [r, v] of Object.entries(views)) if (v) o[r] = await viewOut(v, `${name}-r${r}`);
    return o;
  };
  const furniture: unknown[] = [];
  const materials: unknown[] = [];
  const series = new Set<string>();
  for (const it of items) {
    const slug = slugify(it.id) || 'item';
    if ('custom' in it) {
      const o: Record<string, unknown> = { ...it };
      delete o.assetId;
      o.file = await fileFor(it.assetId, `images/${slug}`);
      if (it.source) {
        const { original, ...rest } = it.source;
        o.source = { file: await fileFor(original, `originals/${slug}`), ...rest };
      }
      if (it.collectionId) series.add(it.collectionId);
      materials.push(o);
    } else {
      const o = JSON.parse(JSON.stringify(it)) as Record<string, unknown>;
      if (it.art.kind === 'image') o.art = { kind: 'image', views: await viewsOut(it.art.views, slug) };
      o.variants = await Promise.all(it.variants.map(async (v) => {
        const vo: Record<string, unknown> = { ...v };
        if (v.views) vo.views = await viewsOut(v.views, `${slug}-${slugify(v.id) || 'v'}`);
        return vo;
      }));
      series.add(it.collectionId);
      furniture.push(o);
    }
  }
  if (missing.length) throw new Error(`找不到 ${missing.length} 張圖片素材，無法匯出`);
  const collections = [...series].map((id) => catalog.collection(id)).filter((c): c is CollectionDef => !!c && !c.builtIn)
    .map(({ id, name, color }) => ({ id, name, color }));
  const json = {
    kind: PACK_KIND, formatVersion: PACK_FORMAT_VERSION, exportedAt: Date.now(), collections,
    ...(furniture.length ? { furniture } : {}), ...(materials.length ? { materials } : {}),
  };
  return zipStore([{ path: 'furniture.json', data: new TextEncoder().encode(JSON.stringify(json, null, 2)) }, ...files]);
}
