/**
 * Browser side of structured furniture files: turning a validated report into drafts /
 * published items, and exporting one item (definition + every image it needs) as a ZIP
 * that imports back to the same furniture.
 */
import type { FurnitureCatalog } from '../data/catalog';
import { getAsset } from '../data/assets';
import { newId } from '../model/room';
import type { CollectionDef, CustomMaterial, FurnitureDefinition, ImageView, RoomData, Rotation } from '../model/types';
import { BLUEPRINT_FILE_KIND, PACK_MANIFEST_KIND, PACK_SCHEMA_VERSION } from './packIO';
import type { Blueprint } from '../model/blueprint';
import { contentHash } from './packPlan';
import type { InstalledPack } from '../data/packs';
import { GAME_VERSION } from '../version';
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
  const { json, files } = await packContent(items, catalog);
  return zipStore([{ path: 'furniture.json', data: new TextEncoder().encode(JSON.stringify(json, null, 2)) }, ...files]);
}

/** `furniture.json` + image files for these items. `ids` renames items on the way out (pack ids). */
async function packContent(items: Array<FurnitureDefinition | CustomMaterial>, catalog: FurnitureCatalog, ids?: Map<string, string>) {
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
      const o: Record<string, unknown> = { ...it, id: ids?.get(it.id) ?? it.id };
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
      o.id = ids?.get(it.id) ?? it.id;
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
  return { json, files };
}

export interface PackExportOptions {
  packId: string;
  version: string;
  name: string;
  description?: string;
  creator?: string;
  /** The series the pack is about (its texts and cover go into the manifest). */
  collection?: CollectionDef;
  furniture: FurnitureDefinition[];
  materials: CustomMaterial[];
  /** Demo rooms (the first one becomes the series demo room). */
  rooms: RoomData[];
  /** BLUEPRINTS (STAGE 4.4): custom furniture they use is packed too. */
  blueprints?: Blueprint[];
  /** The installed record of this pack, if the series came from one: keeps pack ids and versions stable. */
  installed?: InstalledPack;
  now?: Date;
}

export interface PackExportResult {
  zip: Uint8Array;
  manifest: Record<string, unknown>;
  /** Items added because an included room or blueprint uses them. */
  dependencies: { furniture: number; materials: number };
}

/**
 * A complete FURNITURE PACK: manifest.json + furniture.json + images + demo rooms + cover.
 * Built-in furniture is never packed (every game has it). Custom furniture and floors that
 * an included room uses are packed automatically, so the pack works in an empty world.
 */
export async function exportPack(o: PackExportOptions, catalog: FurnitureCatalog): Promise<PackExportResult> {
  const furniture = o.furniture.filter((d) => !catalog.isBuiltIn(d.id));
  const materials = [...o.materials];
  const deps = { furniture: 0, materials: 0 };
  for (const r of o.rooms) {
    for (const i of r.furnitureInstances) {
      if (catalog.isBuiltIn(i.furnitureId) || furniture.some((d) => d.id === i.furnitureId)) continue;
      const d = catalog.get(i.furnitureId);
      if (!d) throw new Error(`房間「${r.name}」用到找不到的家具 ${i.furnitureId}`);
      furniture.push(d);
      deps.furniture++;
    }
    for (const id of new Set([...r.floorData.tiles, r.wallData.left.wallpaper, r.wallData.right.wallpaper])) {
      const m = catalog.material(id);
      if (!m || materials.some((x) => x.id === id)) continue;
      materials.push(m);
      deps.materials++;
    }
  }
  for (const bp of o.blueprints ?? []) {
    for (const fid of new Set(bp.items.map((i) => i.furnitureId))) {
      if (catalog.isBuiltIn(fid) || furniture.some((d) => d.id === fid)) continue;
      const d = catalog.get(fid);
      if (!d) throw new Error(`藍圖「${bp.name}」用到找不到的家具 ${fid}`);
      furniture.push(d);
      deps.furniture++;
    }
  }
  // local id -> pack id (an item installed as a copy goes back out under its pack id)
  const ids = new Map<string, string>();
  const taken = new Set([...furniture, ...materials].map((x) => x.id));
  for (const [packId, rec] of [...Object.entries(o.installed?.furniture ?? {}), ...Object.entries(o.installed?.materials ?? {})]) {
    if (rec.local !== packId && taken.has(rec.local) && !taken.has(packId)) { ids.set(rec.local, packId); taken.add(packId); }
  }
  const { json, files } = await packContent([...furniture, ...materials], catalog, ids);
  const enc = new TextEncoder();
  const entries: ZipEntry[] = [];

  const versions: Array<{ id: string; version: number }> = [];
  for (const d of furniture) {
    const packId = ids.get(d.id) ?? d.id;
    const rec = o.installed?.furniture[packId];
    const base = rec?.version ?? 1;
    versions.push({ id: packId, version: rec && rec.local === d.id && (await contentHash(d)) !== rec.hash ? base + 1 : base });
  }

  const roomFiles: Array<{ id: string; name: string; file: string }> = [];
  for (const r of o.rooms) {
    const room: RoomData = JSON.parse(JSON.stringify(r));
    for (const k of ['thumbnail', 'snapshot', 'favorite', 'archived', 'categoryId', 'lastOpenedAt', 'origin'] as const) delete room[k];
    room.furnitureInstances = room.furnitureInstances.map((i) => ({ ...i, furnitureId: ids.get(i.furnitureId) ?? i.furnitureId }));
    room.floorData = { tiles: room.floorData.tiles.map((t) => ids.get(t) ?? t) };
    room.wallData.left.wallpaper = ids.get(room.wallData.left.wallpaper) ?? room.wallData.left.wallpaper;
    room.wallData.right.wallpaper = ids.get(room.wallData.right.wallpaper) ?? room.wallData.right.wallpaper;
    let file = `rooms/${slugify(r.name) || 'room'}.json`;
    for (let n = 2; roomFiles.some((x) => x.file === file); n++) file = `rooms/${slugify(r.name) || 'room'}-${n}.json`;
    entries.push({ path: file, data: enc.encode(JSON.stringify({ kind: 'pocket-rooms/room', schemaVersion: room.schemaVersion, room }, null, 1)) });
    roomFiles.push({ id: room.id, name: room.name, file });
  }

  const bpFiles: Array<{ id: string; name: string; file: string }> = [];
  for (const b of o.blueprints ?? []) {
    const bp: Blueprint = JSON.parse(JSON.stringify(b));
    for (const k of ['favorite', 'archived', 'source', 'cover'] as const) delete bp[k];
    bp.items = bp.items.map((i) => ({ ...i, furnitureId: ids.get(i.furnitureId) ?? i.furnitureId }));
    bp.dependencies = bp.dependencies.map((d) => ({ ...d, furnitureId: ids.get(d.furnitureId) ?? d.furnitureId }));
    const slug = slugify(b.name) || 'blueprint';
    let base = `blueprints/${slug}`;
    for (let n = 2; bpFiles.some((x) => x.file === `${base}.json`); n++) base = `blueprints/${slug}-${n}`;
    let coverFile: string | undefined;
    const blob = b.cover ? await getAsset(b.cover) : undefined;
    if (blob) {
      coverFile = `${base}.${TYPE_EXT[blob.type] ?? 'png'}`;
      entries.push({ path: coverFile, data: new Uint8Array(await blob.arrayBuffer()) });
    }
    const rel = coverFile ? coverFile.slice('blueprints/'.length) : undefined;
    entries.push({ path: `${base}.json`, data: enc.encode(JSON.stringify({ kind: BLUEPRINT_FILE_KIND, schemaVersion: bp.schemaVersion, blueprint: bp, ...(rel ? { cover: rel } : {}) }, null, 1)) });
    bpFiles.push({ id: bp.id, name: bp.name, file: `${base}.json` });
  }

  let cover: string | undefined;
  if (o.collection?.cover) {
    const blob = await getAsset(o.collection.cover);
    if (blob) {
      cover = `preview/cover.${TYPE_EXT[blob.type] ?? 'png'}`;
      entries.push({ path: cover, data: new Uint8Array(await blob.arrayBuffer()) });
    }
  }

  const c = o.collection;
  const manifest: Record<string, unknown> = {
    kind: PACK_MANIFEST_KIND,
    schemaVersion: PACK_SCHEMA_VERSION,
    id: o.packId,
    version: o.version,
    name: o.name,
    ...(o.description ? { description: o.description } : {}),
    ...(o.creator ? { creator: o.creator } : {}),
    releasedAt: (o.now ?? new Date()).toISOString().slice(0, 10),
    gameVersion: GAME_VERSION,
    ...(c ? { collection: Object.fromEntries(Object.entries({ id: c.id, name: c.name, subtitle: c.subtitle, description: c.description, color: c.color, creator: c.creator }).filter(([, v]) => v !== undefined)) } : {}),
    ...(cover ? { cover } : {}),
    furniture: versions,
    materials: materials.map((m) => ids.get(m.id) ?? m.id),
    rooms: roomFiles,
    ...(roomFiles.length ? { demoRoom: roomFiles[0].id } : {}),
    ...(bpFiles.length ? { blueprints: bpFiles } : {}),
    dependencies: [],
  };
  const zip = zipStore([
    { path: 'manifest.json', data: enc.encode(JSON.stringify(manifest, null, 2)) },
    { path: 'furniture.json', data: enc.encode(JSON.stringify(json, null, 2)) },
    ...entries,
    ...files,
  ], o.now);
  return { zip, manifest, dependencies: deps };
}
