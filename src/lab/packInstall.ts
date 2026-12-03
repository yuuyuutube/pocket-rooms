/**
 * FURNITURE PACK install (STAGE 4.3): carries out a plan. Items first (images are stored and
 * decoded before any definition refers to them), then the demo rooms (re-pointed at the ids
 * the items got), then the series, then the installed-pack record.
 *
 * Nothing is ever deleted: a structural update of placed furniture becomes a new version (the
 * old one is archived and keeps resolving for rooms), items a new pack version dropped stay,
 * rooms are always added as new rooms.
 */
import type { FurnitureCatalog } from '../data/catalog';
import { newId, DEFAULT_FLOOR, DEFAULT_WALLPAPER } from '../model/room';
import { sanitizeRoom } from '../model/validate';
import type { CollectionDef, CustomMaterial, FurnitureDefinition, RoomData } from '../model/types';
import { USER_SERIES } from '../content/collections';
import { replaceAssets, type ImportReport, type PackFile } from './packIO';
import { blueprintNeeds, itemAction, roomNeeds, type PackChoices, type PackPlan, type PlanContext } from './packPlan';
import { sanitizeBlueprint, type Blueprint } from '../model/blueprint';
import { dependenciesOf } from '../engine/blueprint';
import { saveInstalledPack, type InstalledItem, type InstalledPack } from '../data/packs';

export interface InstallEnv {
  catalog: FurnitureCatalog;
  publishMaterial(m: CustomMaterial): Promise<void>;
  /** Stores (and decodes) one image, returns its asset id. */
  storeImage(f: PackFile): Promise<string>;
  roomExists(id: string): Promise<boolean>;
  putRoom(room: RoomData): Promise<void>;
  /** Stores one blueprint (STAGE 4.4; absent: pack blueprints are skipped). */
  putBlueprint?(bp: Blueprint): Promise<void>;
  plan: PlanContext;
  now?: number;
}

export interface InstallResult {
  created: number;
  updated: number;
  versions: number;
  copies: number;
  skipped: number;
  rooms: RoomData[];
  /** Blueprints added (STAGE 4.4). */
  blueprints: Blueprint[];
  failed: Array<{ name: string; message: string }>;
  collectionId?: string;
}

const unique = <T,>(a: T[]) => [...new Set(a)];

export async function installPack(report: ImportReport, plan: PackPlan, choices: PackChoices, env: InstallEnv): Promise<InstallResult> {
  const { catalog } = env;
  const now = env.now ?? Date.now();
  const out: InstallResult = { created: 0, updated: 0, versions: 0, copies: 0, skipped: 0, rooms: [], blueprints: [], failed: [] };
  const manifest = report.manifest;
  const prev = plan.installed;
  const record: InstalledPack | undefined = manifest ? {
    id: manifest.id, name: manifest.name, version: manifest.version, installedAt: prev?.installedAt ?? now, updatedAt: now,
    ...(prev?.collectionId ? { collectionId: prev.collectionId } : {}), ...(prev?.cover ? { cover: prev.cover } : {}),
    furniture: { ...prev?.furniture }, materials: { ...prev?.materials }, rooms: { ...prev?.rooms }, blueprints: { ...prev?.blueprints },
    history: [...(prev?.history ?? []), { version: manifest.version, at: now }].slice(-30),
  } : undefined;

  // ---------------------------------------------------------------- series the items belong to
  const packSeries = new Map(report.collections.map((c) => [c.id, c]));
  const mainSeries = manifest?.collection?.id ?? report.collections[0]?.id;
  const ensured = new Set<string>();
  const seriesFor = async (id: string | undefined): Promise<string> => {
    if (id && (catalog.collection(id) || packSeries.has(id))) {
      if (!ensured.has(id) && !catalog.collection(id)) await catalog.saveCollection({ ...packSeries.get(id)!, createdAt: now, updatedAt: now });
      ensured.add(id);
      return id;
    }
    if (!catalog.collection(USER_SERIES.id)) await catalog.saveCollection(USER_SERIES);
    return USER_SERIES.id;
  };

  // ---------------------------------------------------------------- items
  const furnitureMap = new Map<string, string>();
  const materialMap = new Map<string, string>();
  const replaced = new Map<string, string>(); // old local id -> new version id
  for (const p of plan.items) {
    const action = itemAction(p, choices.items.has(p.index), choices.existing);
    const map = p.kind === 'furniture' ? furnitureMap : materialMap;
    if (action.kind === 'skip') {
      if (action.local) map.set(p.packId, action.local);
      if (p.status !== 'invalid') out.skipped++;
      if (record && p.status === 'same' && p.local && p.hash) {
        const recs = p.kind === 'furniture' ? record.furniture : record.materials;
        recs[p.packId] = { local: p.local, hash: p.hash, ...(p.version ? { version: p.version } : {}) };
      }
      continue;
    }
    const item = report.items[p.index];
    try {
      const assets = new Map<string, string>();
      for (const [key, f] of item.images) assets.set(key, await env.storeImage(f));
      const id = action.kind === 'overwrite' ? action.local : action.kind === 'create' ? p.packId : newId('lab');
      if (p.kind === 'furniture') {
        const old = action.kind === 'overwrite' ? catalog.get(action.local) : undefined;
        let def = replaceAssets(item.value as FurnitureDefinition, assets);
        def = { ...def, id, createdAt: old?.createdAt ?? now, updatedAt: now, collectionId: await seriesFor(def.collectionId) };
        delete def.archived;
        await catalog.publish(def);
        if (action.kind === 'version') {
          // STAGE 3 versioning: placed rooms keep resolving the old definition, the inventory shows the new one
          await catalog.setArchived(action.local, true);
          replaced.set(action.local, id);
        }
      } else {
        let m = replaceAssets(item.value as CustomMaterial, assets);
        const old = action.kind === 'overwrite' ? catalog.material(action.local) : undefined;
        m = { ...m, id, createdAt: old?.createdAt ?? now, updatedAt: now };
        if (m.collectionId) m.collectionId = await seriesFor(m.collectionId);
        delete m.archived;
        await env.publishMaterial(m);
      }
      map.set(p.packId, id);
      out[action.kind === 'create' ? 'created' : action.kind === 'overwrite' ? 'updated' : action.kind === 'version' ? 'versions' : 'copies']++;
      if (record && p.hash) {
        const rec: InstalledItem = { local: id, hash: p.hash, ...(p.version ? { version: p.version } : {}) };
        (p.kind === 'furniture' ? record.furniture : record.materials)[p.packId] = rec;
      }
    } catch (e) {
      out.failed.push({ name: p.name, message: (e as Error).message || '匯入失敗' });
      if (p.local) map.set(p.packId, p.local);
    }
  }

  // ---------------------------------------------------------------- rooms
  // ids that come from installed dependency packs (their items may have been renamed locally)
  const depLocal = (id: string, kind: 'furniture' | 'materials') => {
    for (const pk of Object.values(env.plan.installed)) { const r = pk[kind][id]; if (r) return r.local; }
    return undefined;
  };
  const roomIdMap = new Map<string, string>();
  for (const pr of plan.rooms) {
    const src = report.rooms[pr.index]?.room;
    if (!src || pr.error || !choices.rooms.has(pr.index)) continue;
    const needs = roomNeeds(report, plan, choices, env.plan, pr.index);
    if (needs.missing.length || needs.pick.length) { out.failed.push({ name: pr.name, message: '房間需要的家具沒有一起匯入' }); continue; }
    const fid = (id: string) => furnitureMap.get(id) ?? (catalog.get(id) ? id : depLocal(id, 'furniture') ?? id);
    const mid = (id: string, fallback: string) => {
      const m = materialMap.get(id) ?? depLocal(id, 'materials') ?? id;
      return env.plan.builtInMaterial(m) || catalog.material(m) ? m : fallback;
    };
    const room: RoomData = JSON.parse(JSON.stringify(src));
    room.furnitureInstances = room.furnitureInstances.map((i) => ({ ...i, furnitureId: fid(i.furnitureId) })).filter((i) => !!catalog.get(i.furnitureId));
    room.floorData = { tiles: room.floorData.tiles.map((t) => mid(t, DEFAULT_FLOOR)) };
    room.wallData = {
      ...room.wallData,
      left: { ...room.wallData.left, wallpaper: mid(room.wallData.left.wallpaper, DEFAULT_WALLPAPER) },
      right: { ...room.wallData.right, wallpaper: mid(room.wallData.right.wallpaper, DEFAULT_WALLPAPER) },
    };
    if (await env.roomExists(room.id)) room.id = newId('room');
    const fresh = sanitizeRoom({
      ...room, createdAt: now, updatedAt: now,
      origin: { kind: 'pack', ...(manifest ? { from: manifest.id } : {}), name: manifest?.name ?? room.name, at: now },
    });
    await env.putRoom(fresh);
    out.rooms.push(fresh);
    roomIdMap.set(pr.id, fresh.id);
    if (record) record.rooms[pr.id] = fresh.id;
  }

  // ---------------------------------------------------------------- blueprints (STAGE 4.4)
  // always added as new blueprints with fresh ids; furniture re-pointed like rooms; nothing existing is replaced
  const bpIdMap = new Map<string, string>();
  const chosenBps = plan.blueprints.filter((pb) => !pb.error && choices.blueprints?.has(pb.index) && report.blueprints[pb.index]?.value);
  for (const pb of chosenBps) bpIdMap.set(pb.id, newId('bp'));
  for (const pb of env.putBlueprint ? chosenBps : []) {
    const src = report.blueprints[pb.index];
    const needs = blueprintNeeds(report, plan, choices, env.plan, pb.index);
    if (needs.missing.length || needs.pick.length) { out.failed.push({ name: pb.name, message: '藍圖需要的家具沒有一起匯入' }); continue; }
    try {
      const fid = (id: string) => furnitureMap.get(id) ?? (catalog.get(id) ? id : depLocal(id, 'furniture') ?? id);
      const raw: Blueprint = JSON.parse(JSON.stringify(src.value));
      raw.items = raw.items.map((i) => ({ ...i, furnitureId: fid(i.furnitureId) }));
      raw.id = bpIdMap.get(pb.id)!;
      const fam = raw.family && bpIdMap.get(raw.family);
      if (fam) raw.family = fam; else { delete raw.family; raw.version = 1; }
      raw.createdAt = now;
      raw.updatedAt = now;
      raw.dependencies = dependenciesOf(raw.items, catalog);
      raw.source = { kind: 'pack', packId: manifest?.id ?? 'loose', version: manifest?.version ?? '', key: pb.id };
      if (src.cover) {
        try { raw.cover = await env.storeImage(src.cover); } catch { delete raw.cover; }
      }
      const bp = sanitizeBlueprint(raw);
      if (!bp) throw new Error('藍圖資料無效');
      await env.putBlueprint!(bp);
      out.blueprints.push(bp);
      if (record) record.blueprints![pb.id] = bp.id;
    } catch (e) {
      out.failed.push({ name: pb.name, message: (e as Error).message || '匯入失敗' });
    }
  }

  // ---------------------------------------------------------------- the pack's series
  if (mainSeries && (packSeries.has(mainSeries) || catalog.collection(mainSeries))) {
    const existing = catalog.collection(mainSeries);
    const base = packSeries.get(mainSeries);
    let next: CollectionDef = existing
      // a series the player already has keeps the player's texts; the pack's release info is updated
      ? { ...existing, ...(manifest ? { version: manifest.version } : {}), ...(base?.creator ? { creator: base.creator } : {}), ...(base?.releasedAt ? { releasedAt: base.releasedAt } : {}) }
      : { ...base!, createdAt: now };
    next.updatedAt = now;
    if (report.cover) {
      try {
        const cover = await env.storeImage(report.cover);
        if (!existing?.cover || existing.cover === prev?.cover) { next.cover = cover; if (record) record.cover = cover; }
      } catch (e) {
        out.failed.push({ name: '系列封面', message: (e as Error).message || '封面無法讀取' });
      }
    }
    const order = report.items.filter((i) => i.kind === 'furniture' && i.value).map((i) => furnitureMap.get(i.id)).filter((x): x is string => !!x && !!catalog.get(x));
    const items = (next.items ?? []).map((id) => replaced.get(id) ?? id);
    next.items = unique([...items, ...order]);
    if (!next.items.length) delete next.items;
    const demo = (manifest?.demoRoom && roomIdMap.get(manifest.demoRoom)) ?? out.rooms[0]?.id;
    const demoWasOurs = !!existing?.demoRoom && Object.values(prev?.rooms ?? {}).includes(existing.demoRoom);
    if (demo && (!existing?.demoRoom || demoWasOurs)) next.demoRoom = demo;
    await catalog.saveCollection(next);
    out.collectionId = mainSeries;
    if (record) record.collectionId = mainSeries;
  }

  if (record) await saveInstalledPack(record);
  return out;
}
