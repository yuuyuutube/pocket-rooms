/**
 * WORLD BACKUP selection and merging (STAGE 4.6). Pure functions over plain world copies, so
 * they are tested without a browser:
 *
 * - `selectWorld`: a subset of a world (chosen rooms, series, blueprints, photos, settings)
 *   plus everything it needs: custom furniture the rooms / blueprints / series use, their
 *   series, custom floors and wallpapers, room snapshots, and every image referenced.
 * - `mergeWorlds`: what a backup adds to the current world. Same id + same content is
 *   skipped; same id + different content is kept twice (the backup's copy gets a new id and
 *   EVERY reference to it inside the added records is rewritten) or the current one is kept.
 *   Images are matched by content (sha256), so identical pictures are stored once.
 *
 * Nothing here writes; `backup.ts` applies the result in one IndexedDB transaction.
 */
import { RECORD_STORES, type RecordStore } from './db';
import { newId } from '../model/room';
import { BUILT_IN_COLLECTIONS } from '../content/collections';
import type { AssetEntry, WorldSnapshot } from './backup';

type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const BUILT_IN_SERIES = new Set(BUILT_IN_COLLECTIONS.map((c) => c.id));

/** Every string in a value (deep). */
export function stringsOf(v: unknown, out = new Set<string>()): Set<string> {
  if (typeof v === 'string') out.add(v);
  else if (Array.isArray(v)) for (const x of v) stringsOf(x, out);
  else if (isObj(v)) for (const x of Object.values(v)) stringsOf(x, out);
  return out;
}

/** Replaces string VALUES (never keys) equal to a key of `map`. */
export function remapStrings<T>(v: T, map: Map<string, string>): T {
  if (!map.size) return v;
  const walk = (x: unknown): unknown => {
    if (typeof x === 'string') return map.get(x) ?? x;
    if (Array.isArray(x)) return x.map(walk);
    if (isObj(x)) {
      const o: Rec = {};
      for (const [k, val] of Object.entries(x)) o[k] = walk(val);
      return o;
    }
    return x;
  };
  return walk(v) as T;
}

// --------------------------------------------------------------------- selection

export interface WorldSelection {
  /** Room ids (their snapshots come along). */
  rooms: string[];
  /** Series ids (their custom members come along). */
  collections: string[];
  blueprints: string[];
  photos: boolean;
  /** Preferences, favourites, categories, tags (kv). */
  settings: boolean;
}

export interface SelectedWorld {
  records: Record<RecordStore, Rec[]>;
  kv: Array<[string, unknown]>;
  assetIds: Set<string>;
  /** What came along without being chosen. */
  auto: { furniture: number; materials: number; collections: number; snapshots: number };
}

const emptyRecords = (): Record<RecordStore, Rec[]> => ({ rooms: [], furniture: [], collections: [], materials: [], drafts: [], blueprints: [], photos: [] });

function roomFurniture(r: Rec): string[] {
  return (Array.isArray(r.furnitureInstances) ? r.furnitureInstances : []).map((i) => str(isObj(i) ? i.furnitureId : '')).filter(Boolean);
}
function roomMaterials(r: Rec): string[] {
  const out: string[] = [];
  if (isObj(r.floorData) && Array.isArray(r.floorData.tiles)) for (const t of r.floorData.tiles) if (typeof t === 'string') out.push(t);
  if (isObj(r.wallData)) for (const side of [r.wallData.left, r.wallData.right]) if (isObj(side) && typeof side.wallpaper === 'string') out.push(side.wallpaper);
  return out;
}

/**
 * The chosen part of a world and its dependencies. `assetIds` lists the world's assets that
 * the selected records (and settings) reference.
 */
export function selectWorld(w: { records: Record<RecordStore, Rec[]>; kv: Array<[string, unknown]> }, sel: WorldSelection, allAssetIds: Iterable<string>): SelectedWorld {
  const R = w.records;
  const byId = (s: RecordStore) => new Map(R[s].map((r) => [str(r.id), r]));
  const furniture = byId('furniture'), materials = byId('materials'), collections = byId('collections');
  const pickRooms = new Set(sel.rooms);
  const rooms = R.rooms.filter((r) => (!r.snapshot && pickRooms.has(str(r.id))) || (isObj(r.snapshot) && pickRooms.has(str(r.snapshot.of))));
  const blueprints = R.blueprints.filter((b) => sel.blueprints.includes(str(b.id)));
  const photos = sel.photos ? R.photos : [];

  const fIds = new Set<string>(), mIds = new Set<string>(), cIds = new Set<string>(sel.collections.filter((id) => collections.has(id)));
  for (const r of rooms) {
    for (const id of roomFurniture(r)) if (furniture.has(id)) fIds.add(id);
    for (const id of roomMaterials(r)) if (materials.has(id)) mIds.add(id);
  }
  for (const b of blueprints) for (const it of Array.isArray(b.items) ? b.items : []) {
    const id = str(isObj(it) ? it.furnitureId : '');
    if (furniture.has(id)) fIds.add(id);
  }
  // members of chosen series
  for (const f of R.furniture) if (cIds.has(str(f.collectionId))) fIds.add(str(f.id));
  for (const id of sel.collections) {
    const c = collections.get(id);
    for (const m of Array.isArray(c?.items) ? c!.items : []) if (typeof m === 'string' && furniture.has(m)) fIds.add(m);
  }
  for (const m of R.materials) if (cIds.has(str(m.collectionId))) mIds.add(str(m.id));
  // series of the furniture that came along (so its series badge resolves)
  const autoC = new Set<string>();
  for (const id of [...fIds, ...mIds]) {
    const c = str((furniture.get(id) ?? materials.get(id))?.collectionId);
    if (c && collections.has(c) && !cIds.has(c)) { cIds.add(c); autoC.add(c); }
  }

  const records = emptyRecords();
  records.rooms = rooms;
  records.blueprints = blueprints;
  records.photos = photos;
  records.furniture = R.furniture.filter((f) => fIds.has(str(f.id)));
  records.materials = R.materials.filter((m) => mIds.has(str(m.id)));
  records.collections = R.collections.filter((c) => cIds.has(str(c.id)));

  const roomIds = new Set(rooms.filter((r) => !r.snapshot).map((r) => str(r.id)));
  const kv: Array<[string, unknown]> = [];
  for (const [k, v] of w.kv) {
    if (k.startsWith('thumb:')) { if (roomIds.has(k.slice(6))) kv.push([k, v]); continue; }
    if (sel.settings) kv.push([k, v]);
    // categories travel with rooms even without the other settings
    else if (k === 'roomCategories' && roomIds.size) kv.push([k, v]);
  }
  const strings = new Set<string>();
  for (const s of RECORD_STORES) stringsOf(records[s], strings);
  stringsOf(kv.map(([, v]) => v), strings);
  const assetIds = new Set<string>();
  for (const id of allAssetIds) if (strings.has(id)) assetIds.add(id);

  return {
    records, kv, assetIds,
    auto: {
      furniture: fIds.size,
      materials: mIds.size,
      collections: autoC.size,
      snapshots: rooms.filter((r) => r.snapshot).length,
    },
  };
}

// --------------------------------------------------------------------- merging

export type ConflictPolicy = 'keepBoth' | 'keepCurrent';
export type MergeKind = 'rooms' | 'snapshots' | 'furniture' | 'materials' | 'collections' | 'blueprints' | 'photos' | 'drafts' | 'assets';
export const MERGE_KINDS: MergeKind[] = ['rooms', 'snapshots', 'furniture', 'materials', 'collections', 'blueprints', 'photos', 'drafts', 'assets'];

export interface MergeStats { added: number; same: number; copied: number; kept: number }
export interface MergeReport {
  stats: Record<MergeKind, MergeStats>;
  /** Records kept twice: the backup's copy got a new id (and a marked name). */
  copies: Array<{ kind: MergeKind; name: string; from: string; to: string }>;
}
export interface MergeResult {
  /** Records, settings and images to ADD to the current world (nothing is replaced or removed). */
  add: WorldSnapshot;
  report: MergeReport;
}

export const COPY_SUFFIX = '（備份）';
/** Settings that describe this browser's state, never taken from a backup when merging. */
const LOCAL_KV = new Set(['lastRoom', 'seeded', 'seedLevel', 'lastBackupAt', 'lastFullBackupAt', 'tourSeen', 'installedPacks']);

/** Comparable form of a record: timestamps that change on every save are ignored. */
function sameContent(a: Rec, b: Rec) {
  const strip = (r: Rec) => {
    const { updatedAt: _u, savedAt: _s, lastOpenedAt: _l, camera: _c, ...rest } = r;
    return rest;
  };
  return deepEqual(strip(a), strip(b));
}
const deepEqual = (a: unknown, b: unknown) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (isObj(v)) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
  return v;
}

function copyId(id: string, taken: (id: string) => boolean): string {
  const base = id.slice(0, 60);
  for (let i = 2; i < 1000; i++) {
    const next = `${base}-r${i}`;
    if (!taken(next)) return next;
  }
  return newId('copy');
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Plans adding `incoming` (a validated backup, or a selection of one) to `current`.
 * Parent / child instances, surfaces and instance ids live inside a room record and keep
 * working because a room is only ever copied whole.
 */
export async function mergeWorlds(current: WorldSnapshot, incoming: WorldSnapshot, policy: ConflictPolicy = 'keepBoth'): Promise<MergeResult> {
  const stats = Object.fromEntries(MERGE_KINDS.map((k) => [k, { added: 0, same: 0, copied: 0, kept: 0 }])) as Record<MergeKind, MergeStats>;
  const copies: MergeReport['copies'] = [];

  // ---- images by content
  const curAssets = new Map(current.assets.map((a) => [a.id, a]));
  const curHash = new Map<string, string>();
  const hashOf = new Map<AssetEntry, string>();
  for (const a of current.assets) { const h = await sha256(a.bytes); hashOf.set(a, h); if (!curHash.has(h)) curHash.set(h, a.id); }
  const assetMap = new Map<string, string>();
  const addAssets: AssetEntry[] = [];
  const takenAsset = (id: string) => curAssets.has(id) || addAssets.some((a) => a.id === id);
  const addedHash = new Map<string, string>();
  for (const a of incoming.assets) {
    const h = await sha256(a.bytes);
    const same = curAssets.get(a.id);
    if (same && hashOf.get(same) === h) { stats.assets.same++; continue; }
    const existing = curHash.get(h) ?? addedHash.get(h);
    if (existing) { assetMap.set(a.id, existing); stats.assets.same++; continue; }
    if (takenAsset(a.id)) {
      const id = newId('asset');
      assetMap.set(a.id, id);
      addAssets.push({ ...a, id });
      addedHash.set(h, id);
      stats.assets.copied++;
    } else {
      addAssets.push(a);
      addedHash.set(h, a.id);
      stats.assets.added++;
    }
  }
  const inc: Record<RecordStore, Rec[]> = remapStrings(clone(incoming.records), assetMap);

  // ---- decide every record: same / kept / added / copied (new id)
  type Decision = { rec: Rec; to: string; copy: boolean };
  const maps: Record<string, Map<string, string>> = {};
  const decide = (store: RecordStore, kind: MergeKind, list: Rec[], curList: Rec[], opts: { mayCopy?: (r: Rec) => boolean } = {}): Decision[] => {
    const cur = new Map(curList.map((r) => [str(r.id), r]));
    const taken = new Set([...cur.keys(), ...list.map((r) => str(r.id))]);
    const map = (maps[kind] ??= new Map());
    const out: Decision[] = [];
    for (const r of list) {
      const id = str(r.id);
      const c = cur.get(id);
      if (!c) { out.push({ rec: r, to: id, copy: false }); stats[kind].added++; continue; }
      if (sameContent(c, r)) { stats[kind].same++; continue; }
      if (policy === 'keepCurrent' || (opts.mayCopy && !opts.mayCopy(r))) { stats[kind].kept++; continue; }
      const to = copyId(id, (x) => taken.has(x));
      taken.add(to);
      map.set(id, to);
      out.push({ rec: r, to, copy: true });
      stats[kind].copied++;
      copies.push({ kind, name: str(r.name) || str(isObj(r.data) ? r.data.name : '') || id, from: id, to });
    }
    void store;
    return out;
  };

  const curRooms = current.records.rooms;
  const dCollections = decide('collections', 'collections', inc.collections, current.records.collections, { mayCopy: (r) => !BUILT_IN_SERIES.has(str(r.id)) });
  const dFurniture = decide('furniture', 'furniture', inc.furniture, current.records.furniture);
  const dMaterials = decide('materials', 'materials', inc.materials, current.records.materials);
  const dRooms = decide('rooms', 'rooms', inc.rooms.filter((r) => !r.snapshot), curRooms.filter((r) => !r.snapshot));
  const dSnaps = decide('rooms', 'snapshots', inc.rooms.filter((r) => r.snapshot), curRooms.filter((r) => r.snapshot));
  const dBlueprints = decide('blueprints', 'blueprints', inc.blueprints, current.records.blueprints);
  const dPhotos = decide('photos', 'photos', inc.photos, current.records.photos);
  const dDrafts = decide('drafts', 'drafts', inc.drafts, current.records.drafts);

  const m = (kind: MergeKind) => maps[kind] ?? new Map<string, string>();
  const via = (kind: MergeKind, id: unknown) => (typeof id === 'string' ? m(kind).get(id) ?? id : id);
  const named = (r: Rec, copy: boolean) => (copy && typeof r.name === 'string' ? { ...r, name: `${r.name.slice(0, 40)}${COPY_SUFFIX}` } : r);

  // ---- rewrite references inside the added records
  const out: Record<RecordStore, Rec[]> = { rooms: [], furniture: [], collections: [], materials: [], drafts: [], blueprints: [], photos: [] };
  const room = (d: Decision) => {
    const r = clone(named(d.rec, d.copy && !d.rec.snapshot));
    r.id = d.to;
    if (Array.isArray(r.furnitureInstances)) for (const i of r.furnitureInstances as Rec[]) i.furnitureId = via('furniture', i.furnitureId);
    if (isObj(r.floorData) && Array.isArray(r.floorData.tiles)) r.floorData.tiles = r.floorData.tiles.map((t) => via('materials', t));
    if (isObj(r.wallData)) for (const side of [r.wallData.left, r.wallData.right]) if (isObj(side)) side.wallpaper = via('materials', side.wallpaper);
    if (isObj(r.snapshot)) r.snapshot.of = via('rooms', r.snapshot.of);
    if (isObj(r.origin) && typeof r.origin.from === 'string') r.origin.from = via('rooms', r.origin.from);
    return r;
  };
  for (const d of dRooms) out.rooms.push(room(d));
  for (const d of dSnaps) out.rooms.push(room(d));
  for (const d of dFurniture) {
    const f = clone(named(d.rec, d.copy));
    f.id = d.to;
    if (typeof f.collectionId === 'string') f.collectionId = via('collections', f.collectionId);
    out.furniture.push(f);
  }
  for (const d of dMaterials) {
    const x = clone(named(d.rec, d.copy));
    x.id = d.to;
    if (typeof x.collectionId === 'string') x.collectionId = via('collections', x.collectionId);
    out.materials.push(x);
  }
  for (const d of dCollections) {
    const c = clone(named(d.rec, d.copy));
    c.id = d.to;
    if (Array.isArray(c.items)) c.items = c.items.map((x) => via('furniture', x));
    if (typeof c.demoRoom === 'string') c.demoRoom = via('rooms', c.demoRoom);
    out.collections.push(c);
  }
  for (const d of dBlueprints) {
    const b = clone(named(d.rec, d.copy));
    b.id = d.to;
    if (Array.isArray(b.items)) for (const it of b.items as Rec[]) it.furnitureId = via('furniture', it.furnitureId);
    if (Array.isArray(b.dependencies)) for (const dep of b.dependencies as Rec[]) {
      dep.furnitureId = via('furniture', dep.furnitureId);
      if (typeof dep.collectionId === 'string') dep.collectionId = via('collections', dep.collectionId);
    }
    if (typeof b.family === 'string') b.family = via('blueprints', b.family);
    out.blueprints.push(b);
  }
  for (const d of dPhotos) {
    const p = clone(named(d.rec, d.copy));
    p.id = d.to;
    if (isObj(p.room) && typeof p.room.id === 'string') p.room.id = via('rooms', p.room.id);
    out.photos.push(p);
  }
  for (const d of dDrafts) {
    const x = clone(d.rec);
    x.id = d.to;
    const kind: MergeKind = x.kind === 'furniture' ? 'furniture' : 'materials';
    if (typeof x.publishedId === 'string') x.publishedId = via(kind, x.publishedId);
    if (isObj(x.data)) {
      if (typeof x.data.id === 'string') x.data.id = via(kind, x.data.id);
      if (typeof x.data.collectionId === 'string') x.data.collectionId = via('collections', x.data.collectionId);
    }
    out.drafts.push(x);
  }

  // ---- settings: lists are joined, maps gain missing entries, local state stays
  const curKv = new Map(current.kv);
  const incKv = remapStrings(clone(incoming.kv), assetMap);
  const kv: Array<[string, unknown]> = [];
  const addedRooms = new Map([...dRooms].map((d) => [str(d.rec.id), d.to]));
  for (const [k, v] of incKv) {
    if (LOCAL_KV.has(k)) continue;
    if (k.startsWith('thumb:')) {
      const to = addedRooms.get(k.slice(6));
      if (to) kv.push([`thumb:${to}`, v]);
      continue;
    }
    const c = curKv.get(k);
    if (k === 'favorites' || k === 'blueprintSampleFavs' || k === 'recents') {
      if (!Array.isArray(v)) continue;
      const kind: MergeKind = k === 'favorites' || k === 'recents' ? 'furniture' : 'blueprints';
      const list = Array.isArray(c) ? [...c] : [];
      if (k === 'recents' && list.length) continue;
      for (const x of v) { const y = via(kind, x); if (!list.includes(y)) list.push(y); }
      if (!deepEqual(list, c)) kv.push([k, list]);
      continue;
    }
    if (k === 'roomCategories') {
      if (!Array.isArray(v)) continue;
      const list = Array.isArray(c) ? [...c] : [];
      const ids = new Set(list.map((x) => str(isObj(x) ? x.id : '')));
      for (const x of v) if (isObj(x) && !ids.has(str(x.id))) list.push(x);
      if (list.length !== (Array.isArray(c) ? c.length : -1)) kv.push([k, list]);
      continue;
    }
    if (k === 'furnitureMeta') {
      if (!isObj(v)) continue;
      const meta: Rec = isObj(c) ? { ...c } : {};
      let changed = false;
      for (const [id, e] of Object.entries(v)) {
        const to = str(via('furniture', id));
        if (!(to in meta)) { meta[to] = e; changed = true; }
      }
      if (changed) kv.push([k, meta]);
      continue;
    }
    if (c === undefined) kv.push([k, v]);
  }

  return { add: { records: out, kv, assets: addAssets }, report: { stats, copies } };
}

/** Totals of a merge report (for the preview line). */
export function mergeTotals(r: MergeReport) {
  let added = 0, same = 0, copied = 0, kept = 0;
  for (const k of MERGE_KINDS) {
    if (k === 'assets') continue;
    added += r.stats[k].added; same += r.stats[k].same; copied += r.stats[k].copied; kept += r.stats[k].kept;
  }
  return { added, same, copied, kept };
}
