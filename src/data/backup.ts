/**
 * WORLD BACKUP: the whole local world (every IndexedDB store) as one ZIP.
 *
 *   manifest.json        kind, versions, counts, dependencies, sha256 + size of every other file
 *   data/<store>.json    records of rooms / furniture / collections / materials / drafts / blueprints / photos
 *   data/kv.json         [key, value] pairs (preferences, favourites, auto thumbnails)
 *   assets/<id>.<ext>    each image blob once (ids are unique keys, content ids dedupe)
 *
 * Restoring never trusts the file: the manifest must match, every file must match its hash,
 * newer formats are refused untouched, and each record goes through the same validators as
 * imports. The write is one IndexedDB transaction over every store, so a failure leaves the
 * current world exactly as it was (see docs/WORLD_BACKUP.md, docs/DATA_MIGRATION.md).
 */
import { ALL_STORES, DB_VERSION, RECORD_STORES, db, kvSet, type RecordStore } from './db';
import { sanitizeBlueprint } from '../model/blueprint';
import { sanitizePhoto } from '../model/photo';
import { release } from './assets';
import { zipStore, unzip, isZip, type ZipEntry } from '../lab/zip';
import { imageHeader } from '../lab/imageOps';
import { FURNITURE_SCHEMA_VERSION, SCHEMA_VERSION } from '../model/types';
import { sanitizeCollection } from '../model/collection';
import { sanitizeRoom } from '../model/validate';
import { checkCustomMaterial, checkFurnitureDefinition, ID_PATTERN } from '../model/furnitureSchema';
import { GAME_VERSION } from '../version';
import { selectWorld, type WorldSelection } from './worldMerge';

export const BACKUP_KIND = 'pocket-rooms/world-backup';
/** Newest format this game reads. Full and light backups are written as 1 (older games read
 * them); selective backups are 2, so a game without merge restore refuses them instead of
 * replacing a whole world with a part of one. */
export const BACKUP_FORMAT_VERSION = 2;
export const WHOLE_FORMAT_VERSION = 1;
export const BACKUP_ZIP_LIMITS = { entries: 50000, totalBytes: 1024 * 1024 * 1024 };
const MAX_KV_BYTES = 4 * 1024 * 1024;
const ASSET_EXT: Record<string, string> = { 'image/png': 'png', 'image/webp': 'webp', 'image/jpeg': 'jpg' };

type Rec = Record<string, unknown>;
export type BackupMode = 'full' | 'light' | 'selective';
export interface AssetEntry { id: string; type: string; createdAt: number; bytes: Uint8Array }
/** Plain copy of a world, independent of IndexedDB (Blobs already read). */
export interface WorldSnapshot {
  records: Record<RecordStore, Rec[]>;
  kv: Array<[string, unknown]>;
  assets: AssetEntry[];
}

export interface BackupCounts {
  rooms: number; snapshots: number; furniture: number; collections: number; materials: number; drafts: number; blueprints: number; photos: number; kv: number; assets: number;
}
export interface BackupManifest {
  kind: typeof BACKUP_KIND;
  formatVersion: number;
  backupId: string;
  gameVersion: string;
  dbVersion: number;
  schema: { room: number; furniture: number };
  createdAt: string;
  mode: BackupMode;
  counts: BackupCounts;
  /** What this backup holds besides records (STAGE 4.6; absent in older backups = everything). */
  included?: { photos: boolean; settings: boolean; thumbnails: boolean; unusedImages: boolean; drafts: boolean };
  /** Ids rooms use that this backup does not contain (built into the game). */
  dependencies: { furniture: string[]; materials: string[]; exteriors: string[] };
  assets: Array<{ id: string; type: string; createdAt: number }>;
  files: Record<string, { size: number; sha256: string }>;
}

export interface BackupProblem { level: 'error' | 'warn'; where: string; message: string }
export interface BackupPreview {
  manifest?: BackupManifest;
  /** Set when the backup cannot be restored at all; nothing is written. */
  fatal?: string;
  /** Validated world (records that failed are left out and listed in `problems`). */
  world?: WorldSnapshot;
  problems: BackupProblem[];
  counts: BackupCounts;
  bytes: number;
}

/** Built-in content of the running game, for dependency checks. */
export interface KnownContent {
  furniture(id: string): boolean;
  material(id: string): boolean;
  exterior(id: string): boolean;
}

const isObj = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);
const enc = new TextEncoder();
const dec = new TextDecoder();

async function sha256(bytes: Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function emptyRecords(): Record<RecordStore, Rec[]> {
  return { rooms: [], furniture: [], collections: [], materials: [], drafts: [], blueprints: [], photos: [] };
}

export function countWorld(w: WorldSnapshot): BackupCounts {
  return {
    rooms: w.records.rooms.filter((r) => !r.snapshot).length, snapshots: w.records.rooms.filter((r) => r.snapshot).length,
    furniture: w.records.furniture.length, collections: w.records.collections.length,
    materials: w.records.materials.length, drafts: w.records.drafts.length, blueprints: w.records.blueprints.length, photos: w.records.photos.length, kv: w.kv.length, assets: w.assets.length,
  };
}

export function worldBytes(w: WorldSnapshot): number {
  let n = 0;
  for (const s of RECORD_STORES) n += enc.encode(JSON.stringify(w.records[s])).length;
  n += enc.encode(JSON.stringify(w.kv)).length;
  for (const a of w.assets) n += a.bytes.length;
  return n;
}

/** Reads every store in one read-only transaction (a consistent snapshot). */
export async function readWorld(): Promise<WorldSnapshot> {
  const d = await db();
  const tx = d.transaction([...ALL_STORES], 'readonly');
  const records = emptyRecords();
  const [rooms, furniture, collections, materials, drafts, blueprints, photos, kvKeys, kvVals, assets] = await Promise.all([
    tx.objectStore('rooms').getAll(),
    tx.objectStore('furniture').getAll(),
    tx.objectStore('collections').getAll(),
    tx.objectStore('materials').getAll(),
    tx.objectStore('drafts').getAll(),
    tx.objectStore('blueprints').getAll(),
    tx.objectStore('photos').getAll(),
    tx.objectStore('kv').getAllKeys(),
    tx.objectStore('kv').getAll(),
    tx.objectStore('assets').getAll(),
  ]);
  await tx.done;
  Object.assign(records, { rooms, furniture, collections, materials, drafts, blueprints, photos } as unknown as Record<RecordStore, Rec[]>);
  const kv = kvKeys.map((k, i) => [String(k), kvVals[i]] as [string, unknown]);
  const out: AssetEntry[] = [];
  for (const a of assets) out.push({ id: a.id, type: a.type || a.blob.type, createdAt: a.createdAt, bytes: new Uint8Array(await a.blob.arrayBuffer()) });
  return { records, kv, assets: out };
}

/** Every string in a value (deep), used for reference checks. */
export function collectStrings(v: unknown, out = new Set<string>()): Set<string> {
  if (typeof v === 'string') out.add(v);
  else if (Array.isArray(v)) for (const x of v) collectStrings(x, out);
  else if (isObj(v)) for (const x of Object.values(v)) collectStrings(x, out);
  return out;
}

/** Asset ids referenced anywhere in the world's records or settings. */
export function referencedAssets(w: Pick<WorldSnapshot, 'records' | 'kv'>, assetIds: Iterable<string>): Set<string> {
  const strings = new Set<string>();
  for (const s of RECORD_STORES) collectStrings(w.records[s], strings);
  collectStrings(w.kv.map(([, v]) => v), strings);
  const used = new Set<string>();
  for (const id of assetIds) if (strings.has(id)) used.add(id);
  return used;
}

function dependencies(w: WorldSnapshot) {
  const ownFurniture = new Set(w.records.furniture.map((f) => String(f.id)));
  const ownMaterials = new Set(w.records.materials.map((m) => String(m.id)));
  const furniture = new Set<string>(), materials = new Set<string>(), exteriors = new Set<string>();
  for (const r of w.records.rooms) {
    for (const i of (Array.isArray(r.furnitureInstances) ? r.furnitureInstances : []) as Rec[]) {
      const id = String(i?.furnitureId ?? '');
      if (id && !ownFurniture.has(id)) furniture.add(id);
    }
    const tiles = isObj(r.floorData) && Array.isArray(r.floorData.tiles) ? r.floorData.tiles : [];
    for (const t of tiles) if (typeof t === 'string' && !ownMaterials.has(t)) materials.add(t);
    const wall = isObj(r.wallData) ? r.wallData : {};
    for (const side of [wall.left, wall.right]) {
      const wp = isObj(side) ? side.wallpaper : undefined;
      if (typeof wp === 'string' && !ownMaterials.has(wp)) materials.add(wp);
    }
    const ext = isObj(r.environmentSettings) ? r.environmentSettings.exterior : undefined;
    if (typeof ext === 'string') exteriors.add(ext);
  }
  return { furniture: [...furniture].sort(), materials: [...materials].sort(), exteriors: [...exteriors].sort() };
}

/** The part of `world` a backup mode writes, and what it leaves out. */
export function backupContent(world: WorldSnapshot, mode: BackupMode, selection?: WorldSelection): { world: WorldSnapshot; included: NonNullable<BackupManifest['included']> } {
  if (mode === 'full') return { world, included: { photos: true, settings: true, thumbnails: true, unusedImages: true, drafts: true } };
  if (mode === 'light') {
    // what rebuilds the world: no album photos, automatic thumbnails or unreferenced images
    const records = { ...world.records, photos: [] };
    const kv = world.kv.filter(([k]) => !k.startsWith('thumb:'));
    const used = referencedAssets({ records, kv }, world.assets.map((a) => a.id));
    return { world: { records, kv, assets: world.assets.filter((a) => used.has(a.id)) }, included: { photos: false, settings: true, thumbnails: false, unusedImages: false, drafts: true } };
  }
  const sel = selection ?? { rooms: [], collections: [], blueprints: [], photos: false, settings: false };
  const part = selectWorld(world, sel, world.assets.map((a) => a.id));
  return {
    world: { records: part.records, kv: part.kv, assets: world.assets.filter((a) => part.assetIds.has(a.id)) },
    included: { photos: sel.photos, settings: sel.settings, thumbnails: true, unusedImages: false, drafts: false },
  };
}

/**
 * Builds the backup ZIP. `full` keeps everything verbatim; `light` leaves out album photos,
 * automatic room thumbnails and images nothing refers to; `selective` holds the chosen rooms,
 * series, blueprints, photos and settings with everything they depend on.
 */
export async function buildBackup(world: WorldSnapshot, opts: { mode?: BackupMode; selection?: WorldSelection; now?: Date } = {}): Promise<{ zip: Uint8Array; manifest: BackupManifest }> {
  const mode = opts.mode ?? 'full';
  const now = opts.now ?? new Date();
  const { world: w, included } = backupContent(world, mode, opts.selection);
  const entries: ZipEntry[] = [];
  for (const s of RECORD_STORES) entries.push({ path: `data/${s}.json`, data: enc.encode(JSON.stringify(w.records[s])) });
  entries.push({ path: 'data/kv.json', data: enc.encode(JSON.stringify(w.kv)) });
  const assets: BackupManifest['assets'] = [];
  for (const a of w.assets) {
    const ext = ASSET_EXT[a.type];
    if (!ext || !ID_PATTERN.test(a.id)) continue;
    entries.push({ path: `assets/${a.id}.${ext}`, data: a.bytes });
    assets.push({ id: a.id, type: a.type, createdAt: a.createdAt });
  }
  const files: BackupManifest['files'] = {};
  for (const e of entries) files[e.path] = { size: e.data.length, sha256: await sha256(e.data) };
  const manifest: BackupManifest = {
    kind: BACKUP_KIND,
    formatVersion: mode === 'selective' ? BACKUP_FORMAT_VERSION : WHOLE_FORMAT_VERSION,
    backupId: `bk-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    gameVersion: GAME_VERSION,
    dbVersion: DB_VERSION,
    schema: { room: SCHEMA_VERSION, furniture: FURNITURE_SCHEMA_VERSION },
    createdAt: now.toISOString(),
    mode,
    counts: { ...countWorld(w), assets: assets.length },
    included,
    dependencies: dependencies(w),
    assets,
    files,
  };
  const zip = zipStore([{ path: 'manifest.json', data: enc.encode(JSON.stringify(manifest, null, 1)) }, ...entries], now);
  return { zip, manifest };
}

export function backupFileName(d = new Date(), mode: BackupMode = 'full'): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `pocket-rooms-${mode === 'full' ? 'world' : mode === 'light' ? 'world-light' : 'part'}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.zip`;
}

/** Exports the current world and remembers when (restore dialog, backup reminder). */
export async function exportWorld(mode: BackupMode = 'full', selection?: WorldSelection): Promise<{ blob: Blob; name: string; manifest: BackupManifest }> {
  const now = new Date();
  const { zip, manifest } = await buildBackup(await readWorld(), { mode, selection, now });
  if (mode !== 'selective') await kvSet('lastBackupAt', now.getTime());
  if (mode === 'full') await kvSet('lastFullBackupAt', now.getTime());
  return { blob: new Blob([zip as BlobPart], { type: 'application/zip' }), name: backupFileName(now, mode), manifest };
}

const ZERO: BackupCounts = { rooms: 0, snapshots: 0, furniture: 0, collections: 0, materials: 0, drafts: 0, blueprints: 0, photos: 0, kv: 0, assets: 0 };

/**
 * Reads and validates a backup without touching the database. `fatal` means refuse;
 * otherwise `world` holds what a restore would write.
 */
export async function parseBackup(bytes: Uint8Array, known: KnownContent): Promise<BackupPreview> {
  const fail = (fatal: string, manifest?: BackupManifest): BackupPreview => ({ fatal, manifest, problems: [], counts: ZERO, bytes: bytes.length });
  if (!isZip(bytes)) return fail('這不是世界備份檔');
  let entries: ZipEntry[];
  try { entries = await unzip(bytes, BACKUP_ZIP_LIMITS); } catch (e) { return fail(`備份檔無法讀取：${(e as Error).message}`); }
  const byPath = new Map(entries.map((e) => [e.path, e.data]));
  const mBytes = byPath.get('manifest.json');
  if (!mBytes) return fail('這不是世界備份檔');
  let m: BackupManifest;
  try { m = JSON.parse(dec.decode(mBytes)); } catch { return fail('備份資訊損毀'); }
  if (!isObj(m) || m.kind !== BACKUP_KIND) return fail('這不是世界備份檔');
  if (typeof m.formatVersion !== 'number' || m.formatVersion > BACKUP_FORMAT_VERSION
    || (typeof m.dbVersion === 'number' && m.dbVersion > DB_VERSION)
    || (isObj(m.schema) && ((m.schema.room as number) > SCHEMA_VERSION || (m.schema.furniture as number) > FURNITURE_SCHEMA_VERSION))) {
    return fail(`這份備份來自較新的版本（${String(m.gameVersion ?? '?')}），請先更新遊戲`, m);
  }
  if (!isObj(m.files)) return fail('備份資訊損毀', m);

  // integrity: every listed file present with the same size and hash
  for (const [path, info] of Object.entries(m.files)) {
    const data = byPath.get(path);
    if (!data || !isObj(info) || data.length !== info.size || (await sha256(data)) !== info.sha256) {
      return fail(`備份檔已損毀（${path}）`, m);
    }
  }
  const problems: BackupProblem[] = [];
  for (const path of byPath.keys()) {
    if (path !== 'manifest.json' && !(path in m.files)) problems.push({ level: 'warn', where: path, message: '不明檔案，已略過' });
  }
  const readJson = (path: string): unknown[] => {
    const data = byPath.get(path);
    if (!data || !(path in m.files)) return [];
    const v = JSON.parse(dec.decode(data));
    if (!Array.isArray(v)) throw new Error(path);
    return v;
  };

  // assets first: records are checked against what is really there
  const assets: AssetEntry[] = [];
  for (const a of Array.isArray(m.assets) ? m.assets : []) {
    if (!isObj(a) || typeof a.id !== 'string' || !ID_PATTERN.test(a.id) || !ASSET_EXT[a.type as string]) {
      problems.push({ level: 'warn', where: 'assets', message: '圖片資訊無效，已略過' });
      continue;
    }
    const path = `assets/${a.id}.${ASSET_EXT[a.type as string]}`;
    const data = byPath.get(path);
    const head = data && imageHeader(data);
    if (!data || !(path in m.files) || !head || head.type !== a.type) {
      problems.push({ level: 'warn', where: path, message: '圖片無效，已略過' });
      continue;
    }
    assets.push({ id: a.id, type: a.type as string, createdAt: typeof a.createdAt === 'number' ? a.createdAt : Date.now(), bytes: data });
  }
  const assetIds = new Set(assets.map((a) => a.id));

  const records = emptyRecords();
  let raw: Record<RecordStore, unknown[]>;
  let kvRaw: unknown[];
  try {
    raw = { rooms: readJson('data/rooms.json'), furniture: readJson('data/furniture.json'), collections: readJson('data/collections.json'), materials: readJson('data/materials.json'), drafts: readJson('data/drafts.json'), blueprints: readJson('data/blueprints.json'), photos: readJson('data/photos.json') };
    kvRaw = readJson('data/kv.json');
  } catch (e) {
    return fail(`備份資料損毀（${(e as Error).message}）`, m);
  }
  const label = (v: unknown) => (isObj(v) && typeof v.name === 'string' ? v.name : isObj(v) && typeof v.id === 'string' ? v.id : '?');
  const seen = (s: RecordStore) => new Set(records[s].map((r) => r.id));

  for (const r of raw.rooms) {
    try {
      const room = sanitizeRoom(r);
      if (room.thumbnail && !assetIds.has(room.thumbnail)) {
        delete room.thumbnail;
        problems.push({ level: 'warn', where: `房間「${room.name}」`, message: '封面圖片遺失，改用自動縮圖' });
      }
      if (seen('rooms').has(room.id)) continue;
      records.rooms.push(room as unknown as Rec);
    } catch (e) {
      problems.push({ level: 'error', where: `房間「${label(r)}」`, message: `無法還原：${(e as Error).message}` });
    }
  }
  for (const f of raw.furniture) {
    const { value, issues } = checkFurnitureDefinition(f, { assets: (id) => assetIds.has(id) });
    if (value && !known.furniture(value.id)) { if (!seen('furniture').has(value.id)) records.furniture.push(value as unknown as Rec); }
    else problems.push({ level: 'error', where: `家具「${label(f)}」`, message: value ? '與內建家具同 ID' : issues.find((i) => i.level === 'error')?.message ?? '無效' });
  }
  for (const c of raw.materials) {
    const { value, issues } = checkCustomMaterial(c, { assets: (id) => assetIds.has(id) });
    if (value) { if (!seen('materials').has(value.id)) records.materials.push(value as unknown as Rec); }
    else problems.push({ level: 'error', where: `素材「${label(c)}」`, message: issues.find((i) => i.level === 'error')?.message ?? '無效' });
  }
  for (const c of raw.collections) {
    const value = JSON.stringify(c).length < 256 * 1024 ? sanitizeCollection(c) : undefined;
    if (value) {
      if (value.cover && !assetIds.has(value.cover)) {
        delete value.cover;
        problems.push({ level: 'warn', where: `系列「${value.name}」`, message: '封面圖片遺失，改用自動封面' });
      }
      if (!seen('collections').has(value.id)) records.collections.push(value as unknown as Rec);
    } else problems.push({ level: 'error', where: `系列「${label(c)}」`, message: '無效' });
  }
  for (const d of raw.drafts) {
    if (isObj(d) && typeof d.id === 'string' && ID_PATTERN.test(d.id) && ['furniture', 'floor', 'wallpaper'].includes(d.kind as string) && isObj(d.data) && JSON.stringify(d).length < 4 * 1024 * 1024) {
      if (!seen('drafts').has(d.id)) records.drafts.push({ ...JSON.parse(JSON.stringify(d)), savedAt: typeof d.savedAt === 'number' ? d.savedAt : Date.now() });
    } else problems.push({ level: 'error', where: `工坊草稿「${isObj(d) && isObj(d.data) ? label(d.data) : '?'}」`, message: '無效' });
  }
  // blueprints (STAGE 4.4; older backups have none)
  for (const b of raw.blueprints) {
    const value = JSON.stringify(b).length < 8 * 1024 * 1024 ? sanitizeBlueprint(b) : undefined;
    if (!value) { problems.push({ level: 'error', where: `藍圖「${label(b)}」`, message: '無效' }); continue; }
    if (value.cover && !assetIds.has(value.cover)) {
      delete value.cover;
      problems.push({ level: 'warn', where: `藍圖「${value.name}」`, message: '封面圖片遺失，改用自動封面' });
    }
    if (!seen('blueprints').has(value.id)) records.blueprints.push(value as unknown as Rec);
  }
  // photos (STAGE 4.5; older backups have none). A photo without its picture is not restored.
  for (const ph of raw.photos) {
    const value = JSON.stringify(ph).length < 64 * 1024 ? sanitizePhoto(ph) : undefined;
    if (!value) { problems.push({ level: 'error', where: `照片「${label(ph)}」`, message: '無效' }); continue; }
    if (!assetIds.has(value.image) || !assetIds.has(value.thumb)) { problems.push({ level: 'warn', where: `照片「${value.name}」`, message: '圖片遺失，已略過' }); continue; }
    if (!seen('photos').has(value.id)) records.photos.push(value as unknown as Rec);
  }
  const kv: Array<[string, unknown]> = [];
  const kvKeys = new Set<string>();
  for (const pair of kvRaw) {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' || pair[0].length > 200 || kvKeys.has(pair[0])) continue;
    const json = JSON.stringify(pair[1]);
    if (json === undefined || json.length > MAX_KV_BYTES) continue;
    kvKeys.add(pair[0]);
    kv.push([pair[0], JSON.parse(json)]);
  }

  // dependencies the running game does not have (rooms keep the instances)
  const world: WorldSnapshot = { records, kv, assets };
  const dep = dependencies(world);
  const missF = dep.furniture.filter((id) => !known.furniture(id));
  const missM = dep.materials.filter((id) => !known.material(id));
  const missE = dep.exteriors.filter((id) => !known.exterior(id));
  if (missF.length) problems.push({ level: 'warn', where: '內建家具', message: `目前版本沒有 ${missF.length} 種家具：${missF.slice(0, 6).join('、')}${missF.length > 6 ? '…' : ''}` });
  if (missM.length) problems.push({ level: 'warn', where: '內建素材', message: `目前版本沒有 ${missM.length} 種地板或壁紙，將顯示為預設` });
  if (missE.length) problems.push({ level: 'warn', where: '外景', message: `目前版本沒有 ${missE.length} 種外景` });

  return { manifest: m, world, problems, counts: countWorld(world), bytes: bytes.length };
}

export class RestoreError extends Error {}

/**
 * Replaces the whole world with `world` in ONE transaction: either every store is replaced
 * or nothing changes. Callers should reload the page afterwards (nothing in memory is valid).
 */
export async function restoreReplace(world: WorldSnapshot): Promise<void> {
  await checkSpace(worldBytes(world));
  // build every blob before the transaction starts (no awaits on foreign work inside it)
  const blobs = world.assets.map((a) => ({ id: a.id, blob: new Blob([a.bytes as BlobPart], { type: a.type }), type: a.type, createdAt: a.createdAt }));
  const d = await db();
  const tx = d.transaction([...ALL_STORES], 'readwrite');
  const done = tx.done;
  done.catch(() => {});
  // every request gets a handler right away: after an abort they all reject
  const writes: Array<Promise<unknown>> = [];
  const add = (p: Promise<unknown>) => { p.catch(() => {}); writes.push(p); };
  try {
    for (const s of ALL_STORES) add(tx.objectStore(s).clear());
    for (const s of RECORD_STORES) for (const r of world.records[s]) add(tx.objectStore(s).put(r as never));
    for (const [k, v] of world.kv) add(tx.objectStore('kv').put(v, k));
    for (const a of blobs) add(tx.objectStore('assets').put(a));
    await Promise.all(writes);
    await done;
  } catch (e) {
    try { tx.abort(); } catch { /* already finished */ }
    throw new RestoreError(`還原失敗，目前的世界沒有變更（${(e as Error).message}）`);
  }
  for (const a of world.assets) release(a.id);
}

/** A part of a world (selective backup) must never replace a whole one. */
export function canReplace(p: BackupPreview): boolean {
  return !!p.world && p.manifest?.mode !== 'selective';
}

async function checkSpace(need: number) {
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.quota && est.usage !== undefined && est.quota - est.usage < need) throw new RestoreError('瀏覽器儲存空間不足，無法還原');
  } catch (e) {
    if (e instanceof RestoreError) throw e;
  }
}

/**
 * Adds records, settings and images (a `mergeWorlds` result) in ONE transaction. Nothing is
 * cleared or replaced: a record or image id that exists by now (another tab) aborts the whole
 * write, so a failure leaves the current world exactly as it was.
 */
export async function restoreMerge(add: WorldSnapshot): Promise<void> {
  await checkSpace(worldBytes(add));
  const blobs = add.assets.map((a) => ({ id: a.id, blob: new Blob([a.bytes as BlobPart], { type: a.type }), type: a.type, createdAt: a.createdAt }));
  const d = await db();
  const tx = d.transaction([...ALL_STORES], 'readwrite');
  const done = tx.done;
  done.catch(() => {});
  const writes: Array<Promise<unknown>> = [];
  const w = (p: Promise<unknown>) => { p.catch(() => {}); writes.push(p); };
  try {
    for (const st of RECORD_STORES) for (const r of add.records[st]) w(tx.objectStore(st).add(r as never));
    for (const a of blobs) w(tx.objectStore('assets').add(a));
    for (const [k, v] of add.kv) w(tx.objectStore('kv').put(v, k));
    await Promise.all(writes);
    await done;
  } catch (e) {
    try { tx.abort(); } catch { /* already finished */ }
    throw new RestoreError(`合併失敗，目前的世界沒有變更（${(e as Error).message}）`);
  }
}
