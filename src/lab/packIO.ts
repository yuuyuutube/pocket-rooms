/**
 * Structured furniture files (docs/FURNITURE_PACK_FORMAT.md §0), pure and DOM free so the
 * browser import and `npm run furniture:validate` share every rule.
 *
 * Input: any mix of JSON files, images and ZIPs (a folder, several picked files or one ZIP).
 * Output: a report with one entry per furniture / material: validated definition (images
 * referenced by placeholders `file:<path>`), issues with exact paths, duplicates, review notes.
 * Nothing here executes imported content: JSON is parsed, images are only sniffed.
 */
import type { CollectionDef, CustomMaterial, FurnitureDefinition, ImageView, RoomData, Rotation } from '../model/types';
import { sanitizeCollection } from '../model/collection';
import { sanitizeRoom } from '../model/validate';
import { sanitizeBlueprint, type Blueprint } from '../model/blueprint';
import { checkCustomMaterial, checkFurnitureDefinition, LIMITS, type Issue } from '../model/furnitureSchema';
import { imageHeader } from './imageOps';
import { isZip, unzip } from './zip';
import { PACK_FORMAT_VERSION, PACK_KIND } from './brief';
import { ENGINE } from '../engine/config';
import { referenceImage } from './reference';

export interface PackFile {
  path: string;
  data: Uint8Array;
}

export const PACK_LIMITS = { files: 2000, imageBytes: 12 * 1024 * 1024, jsonBytes: 4 * 1024 * 1024, items: 500 };
export const FILE_PREFIX = 'file:';

export interface ImportItem {
  kind: 'furniture' | 'material';
  /** JSON file and position, e.g. `furniture.json › furniture[2]`. */
  where: string;
  id: string;
  name: string;
  /** Validated value (images as `file:<path>` placeholders); absent when there are errors. */
  value?: FurnitureDefinition | CustomMaterial;
  issues: Issue[];
  /** Placeholder -> image bytes. */
  images: Map<string, PackFile>;
  /** Items to look at by eye (not errors). */
  review: string[];
  duplicate?: 'builtin' | 'custom' | 'batch';
}

export interface ImportReport {
  items: ImportItem[];
  collections: CollectionDef[];
  fileErrors: Array<{ path: string; message: string }>;
  /** Images nothing refers to. */
  unused: string[];
  /** Files that are neither JSON nor images (scripts, HTML, ...): never read, never stored. */
  ignored: string[];
  /** FURNITURE PACK (STAGE 4.3): present when the files include a `manifest.json`. */
  manifest?: PackManifest;
  /** Cover / preview image from the manifest. */
  cover?: PackFile;
  /** Demo rooms (`pocket-rooms/room` files). */
  rooms: PackRoom[];
  /** Content id (same formula as stored assets) of every image an item uses, by file path. */
  imageIds: Map<string, string>;
  /** BLUEPRINTS (STAGE 4.4, `pocket-rooms/blueprint` files). */
  blueprints: PackBlueprint[];
}

export const PACK_MANIFEST_KIND = 'pocket-rooms/pack';
export const PACK_SCHEMA_VERSION = 1;
export const PACK_ID = /^[a-z0-9][a-z0-9_.-]{0,60}$/i;
export const PACK_VERSION = /^\d{1,6}(\.\d{1,6}){0,3}$/;

/** `manifest.json`: who made the pack and what it contains. Ids: pack id ≠ series id ≠ furniture ids. */
export interface PackManifest {
  id: string;
  schemaVersion: number;
  /** Pack version, e.g. 1.1.0 (furniture keep their own `version` in `furniture`). */
  version: string;
  name: string;
  description?: string;
  creator?: string;
  releasedAt?: string;
  /** Lowest game version the pack was made for. */
  gameVersion?: string;
  /** The series the furniture belongs to (CollectionDef fields; the cover is a file). */
  collection?: CollectionDef;
  /** Furniture listing: id + furniture version (integer, bumped when the item changes). */
  furniture: Array<{ id: string; version?: number }>;
  /** Floor / wallpaper ids. */
  materials: string[];
  /** Pack room id shown as the series demo room. */
  demoRoom?: string;
  /** Other packs this one expects (their furniture is used, not included). */
  dependencies: Array<{ id: string; name?: string; version?: string }>;
  /** Number of blueprints the manifest lists (the files themselves are `pocket-rooms/blueprint`). */
  blueprints: number;
}

export const BLUEPRINT_FILE_KIND = 'pocket-rooms/blueprint';

export interface PackBlueprint {
  where: string;
  /** Blueprint id inside the pack. */
  id: string;
  name: string;
  value?: Blueprint;
  error?: string;
  /** Furniture ids the blueprint uses (unique). */
  furniture: string[];
  cover?: PackFile;
}

export interface PackRoom {
  where: string;
  /** Room id inside the pack. */
  id: string;
  name: string;
  room?: RoomData;
  error?: string;
  /** Furniture ids the room places (unique). */
  furniture: string[];
  /** Floor / wallpaper ids the room uses (unique). */
  materials: string[];
}

/** Numeric dotted version comparison (1.10 > 1.9; missing parts are 0). */
export function compareVersions(a: string, b: string): number {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

/** Same id formula as `contentId` in data/assets.ts, so a pack image can be matched to a stored asset. */
export async function bytesContentId(data: Uint8Array): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data as BufferSource));
  return 'img-' + [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** A reference to anything outside the pack (http:, data:, javascript:, //host ...). */
export const isExternalRef = (ref: string) => /^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith('//');
const EXTERNAL = '不接受外部資源：只能引用家具包內的檔案';

export interface KnownIds {
  builtIn(id: string): boolean;
  custom(id: string): boolean;
  material?(id: string): boolean;
}

const norm = (p: string) => {
  const out: string[] = [];
  for (const s of p.replace(/\\/g, '/').split('/')) {
    if (!s || s === '.') continue;
    if (s === '..') out.pop(); else out.push(s);
  }
  return out.join('/');
};
const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const baseOf = (p: string) => p.slice(p.lastIndexOf('/') + 1);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Unzips archives and normalises paths (a single shared top folder is removed). */
export async function expandFiles(input: PackFile[]): Promise<{ files: PackFile[]; errors: Array<{ path: string; message: string }> }> {
  const files: PackFile[] = [];
  const errors: Array<{ path: string; message: string }> = [];
  for (const f of input) {
    if (isZip(f.data) || /\.zip$/i.test(f.path)) {
      try {
        const inner = await unzip(f.data);
        const prefix = input.length > 1 ? `${f.path.replace(/\.zip$/i, '')}/` : '';
        for (const e of inner) if (!/(^|\/)(__MACOSX|\.DS_Store)/.test(e.path)) files.push({ path: norm(prefix + e.path), data: e.data });
      } catch (e) {
        errors.push({ path: f.path, message: (e as Error).message });
      }
    } else files.push({ path: norm(f.path), data: f.data });
  }
  if (files.length > PACK_LIMITS.files) {
    errors.push({ path: '', message: `檔案太多（${files.length}，上限 ${PACK_LIMITS.files}）` });
    return { files: [], errors };
  }
  const tops = new Set(files.map((f) => (f.path.includes('/') ? f.path.split('/')[0] : '')));
  if (tops.size === 1 && !tops.has('')) {
    const t = [...tops][0].length + 1;
    for (const f of files) f.path = f.path.slice(t);
  }
  return { files, errors };
}

/** Checks one image file: type by bytes, size limits, no SVG. Returns an error message or the header. */
export function checkImage(f: PackFile): { ok: true; type: string; w: number; h: number } | { ok: false; message: string } {
  if (/\.svg$/i.test(f.path)) return { ok: false, message: 'SVG 可能含有程式碼，不接受；請轉成 PNG 或 WebP' };
  if (f.data.length > PACK_LIMITS.imageBytes) return { ok: false, message: `圖片 ${(f.data.length / 1048576).toFixed(1)}MB，超過 12MB` };
  const h = imageHeader(f.data.subarray(0, 65536));
  if (!h) return { ok: false, message: '不是 PNG、WebP 或 JPEG 圖片' };
  if (h.w < 1 || h.h < 1 || h.w > LIMITS.imageSide || h.h > LIMITS.imageSide) return { ok: false, message: `圖片 ${h.w}×${h.h}，最長邊上限 ${LIMITS.imageSide}px` };
  return { ok: true, ...h };
}

interface RawEntry { kind: 'furniture' | 'material'; raw: unknown; where: string; dir: string }

/** Reads and validates everything. `known` flags ids that already exist. */
export async function readPack(input: PackFile[], known: KnownIds): Promise<ImportReport> {
  const { files, errors: fileErrors } = await expandFiles(input);
  const byPath = new Map(files.map((f) => [f.path.toLowerCase(), f]));
  const collections: CollectionDef[] = [];
  const entries: RawEntry[] = [];
  const rooms: PackRoom[] = [];
  const blueprints: PackBlueprint[] = [];
  const blueprintCovers: Array<{ bp: PackBlueprint; ref: string; dir: string }> = [];
  let manifest: PackManifest | undefined;
  let manifestDir = '';
  let coverRef: string | undefined;
  const dec = new TextDecoder('utf-8', { fatal: false });
  const ignored = files.filter((f) => !/\.(json|png|webp|jpe?g|svg|gif|md|txt)$/i.test(f.path)).map((f) => f.path);

  for (const f of files.filter((x) => /\.json$/i.test(x.path))) {
    if (f.data.length > PACK_LIMITS.jsonBytes) { fileErrors.push({ path: f.path, message: 'JSON 檔太大（上限 4MB）' }); continue; }
    let json: unknown;
    try {
      json = JSON.parse(dec.decode(f.data).replace(/^﻿/, ''));
    } catch (e) {
      fileErrors.push({ path: f.path, message: `JSON 格式錯誤：${(e as Error).message}` });
      continue;
    }
    const dir = dirOf(f.path);
    if (isObj(json) && json.kind === PACK_MANIFEST_KIND) {
      if (manifest) { fileErrors.push({ path: f.path, message: '一個家具包只能有一個 manifest.json' }); continue; }
      const m = readManifest(json, f.path, fileErrors);
      if (m) { manifest = m.manifest; coverRef = m.cover; manifestDir = dir; }
      continue;
    }
    if (isObj(json) && json.kind === 'pocket-rooms/room') {
      rooms.push(readRoom(json.room, f.path));
      continue;
    }
    if (isObj(json) && json.kind === BLUEPRINT_FILE_KIND) {
      const bp = readBlueprint(json.blueprint, f.path);
      blueprints.push(bp);
      if (bp.value && typeof json.cover === 'string') blueprintCovers.push({ bp, ref: json.cover, dir });
      continue;
    }
    if (isObj(json) && 'kind' in json) {
      if (json.kind !== PACK_KIND) { fileErrors.push({ path: f.path, message: `不認得的檔案類型 ${String(json.kind)}（需要 ${PACK_KIND}）` }); continue; }
      const v = json.formatVersion;
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) { fileErrors.push({ path: f.path, message: 'formatVersion 必須是正整數' }); continue; }
      if (v > PACK_FORMAT_VERSION) { fileErrors.push({ path: f.path, message: `不支援的格式版本 ${v}（目前支援到 ${PACK_FORMAT_VERSION}），請更新網站` }); continue; }
      if (json.collections !== undefined && !Array.isArray(json.collections)) fileErrors.push({ path: f.path, message: 'collections 必須是陣列' });
      for (const [i, c] of (Array.isArray(json.collections) ? json.collections : []).entries()) {
        if (isObj(c) && typeof c.id === 'string' && /^[a-z0-9][a-z0-9_.-]{0,40}$/i.test(c.id) && typeof c.name === 'string' && c.name.trim()) {
          collections.push({ id: c.id, name: c.name.trim().slice(0, 30), color: typeof c.color === 'string' && /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#f4a7b9', builtIn: false });
        } else fileErrors.push({ path: `${f.path} › collections[${i}]`, message: '系列需要 id 與 name' });
      }
      for (const key of ['furniture', 'materials'] as const) {
        const arr = json[key];
        if (arr === undefined) continue;
        if (!Array.isArray(arr)) { fileErrors.push({ path: f.path, message: `${key} 必須是陣列` }); continue; }
        arr.forEach((raw, i) => entries.push({ kind: key === 'furniture' ? 'furniture' : 'material', raw, where: `${f.path} › ${key}[${i}]`, dir }));
      }
    } else if (Array.isArray(json)) {
      json.forEach((raw, i) => entries.push({ kind: isObj(raw) && 'custom' in raw ? 'material' : 'furniture', raw, where: `${f.path} › [${i}]`, dir }));
    } else if (isObj(json) && ('art' in json || 'footprint' in json)) {
      entries.push({ kind: 'furniture', raw: json, where: f.path, dir });
    } else if (isObj(json) && 'custom' in json) {
      entries.push({ kind: 'material', raw: json, where: f.path, dir });
    } else {
      fileErrors.push({ path: f.path, message: `不是家具檔（需要 "kind": "${PACK_KIND}"）` });
    }
  }
  if (!files.some((x) => /\.json$/i.test(x.path)) && !fileErrors.length) fileErrors.push({ path: '', message: '沒有找到 furniture.json' });
  if (rooms.length > 50) { fileErrors.push({ path: '', message: `房間太多（${rooms.length}，上限 50）` }); rooms.length = 50; }
  if (blueprints.length > 200) { fileErrors.push({ path: '', message: `藍圖太多（${blueprints.length}，上限 200）` }); blueprints.length = 200; }
  if (entries.length > PACK_LIMITS.items) {
    fileErrors.push({ path: '', message: `一次最多匯入 ${PACK_LIMITS.items} 件（目前 ${entries.length}）` });
    entries.length = PACK_LIMITS.items;
  }

  const used = new Set<string>();
  const seen = new Set<string>();
  const items = entries.map((e) => {
    const item = e.kind === 'furniture' ? readFurniture(e, byPath, used) : readMaterial(e, byPath, used);
    if (item.id) {
      if (seen.has(item.id)) {
        item.duplicate = 'batch';
        item.issues.push({ level: 'error', path: 'id', message: `同一批內重複的 ID ${item.id}` });
        delete item.value;
      } else if (e.kind === 'furniture' && known.builtIn(item.id)) {
        item.duplicate = 'builtin';
        item.review.push('ID 與內建家具相同，匯入時會改用新的 ID');
      } else if (e.kind === 'furniture' ? known.custom(item.id) : known.material?.(item.id)) {
        item.duplicate = 'custom';
        item.review.push('已有同 ID 的家具：匯入後成為它的修改草稿，發布前會檢查房間使用情形');
      }
      seen.add(item.id);
    }
    return item;
  });
  let cover: PackFile | undefined;
  if (coverRef) {
    const f = isExternalRef(coverRef) ? undefined : findFile(coverRef, manifestDir, byPath);
    const chk = f && checkImage(f);
    if (!f || !chk) fileErrors.push({ path: 'manifest.json › cover', message: isExternalRef(coverRef) ? EXTERNAL : `找不到封面圖片 ${coverRef}` });
    else if (!chk.ok) fileErrors.push({ path: f.path, message: chk.message });
    else { cover = f; used.add(f.path); }
  }
  if (manifest?.collection && !collections.some((c) => c.id === manifest!.collection!.id)) collections.unshift(manifest.collection);
  if (manifest) {
    const have = new Set(items.filter((i) => i.kind === 'furniture').map((i) => i.id));
    for (const { id } of manifest.furniture) if (!have.has(id)) fileErrors.push({ path: 'manifest.json › furniture', message: `manifest 列出的家具 ${id} 不在家具檔裡` });
    if (manifest.demoRoom && !rooms.some((r) => r.id === manifest!.demoRoom)) fileErrors.push({ path: 'manifest.json › demoRoom', message: `找不到示範房間 ${manifest.demoRoom}` });
  }
  const bpIds = new Set<string>();
  for (const b of blueprints) {
    if (b.id && bpIds.has(b.id)) { b.error = `同一個家具包內重複的藍圖 ID ${b.id}`; delete b.value; }
    bpIds.add(b.id);
  }
  for (const { bp, ref, dir } of blueprintCovers) {
    if (!bp.value) continue;
    const f = isExternalRef(ref) ? undefined : findFile(ref, dir, byPath);
    const chk = f && checkImage(f);
    if (f && chk && chk.ok) { bp.cover = f; used.add(f.path); }
    else fileErrors.push({ path: `${bp.where} › cover`, message: isExternalRef(ref) ? EXTERNAL : f && chk && !chk.ok ? chk.message : `找不到藍圖封面 ${ref}（會改用自動封面）` });
  }
  const roomIds = new Set<string>();
  for (const r of rooms) {
    if (r.id && roomIds.has(r.id)) { r.error = `同一個家具包內重複的房間 ID ${r.id}`; delete r.room; }
    roomIds.add(r.id);
  }
  const imageIds = new Map<string, string>();
  for (const it of items) for (const f of it.images.values()) if (!imageIds.has(f.path)) imageIds.set(f.path, await bytesContentId(f.data));
  if (cover && !imageIds.has(cover.path)) imageIds.set(cover.path, await bytesContentId(cover.data));
  for (const b of blueprints) if (b.cover && !imageIds.has(b.cover.path)) imageIds.set(b.cover.path, await bytesContentId(b.cover.data));
  const unused = files.filter((f) => !/\.json$/i.test(f.path) && !used.has(f.path) && /\.(png|webp|jpe?g|svg|gif)$/i.test(f.path)).map((f) => f.path);
  return { items, collections, fileErrors, unused, ignored, manifest, cover, rooms, imageIds, blueprints };
}

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);

function readManifest(json: Record<string, unknown>, path: string, errors: ImportReport['fileErrors']): { manifest: PackManifest; cover?: string } | undefined {
  const err = (message: string) => { errors.push({ path, message }); };
  const v = json.schemaVersion;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) { err('schemaVersion 必須是正整數'); return undefined; }
  if (v > PACK_SCHEMA_VERSION) { err(`不支援的家具包格式 ${v}（目前支援到 ${PACK_SCHEMA_VERSION}），請更新網站`); return undefined; }
  if (typeof json.id !== 'string' || !PACK_ID.test(json.id)) { err('家具包需要 id（英數字與 . _ -）'); return undefined; }
  const name = text(json.name, 40);
  if (!name) { err('家具包需要 name'); return undefined; }
  const version = typeof json.version === 'string' && PACK_VERSION.test(json.version) ? json.version : undefined;
  if (!version) err('version 必須是像 1.0.0 的版本號，先當作 1.0.0');
  const m: PackManifest = { id: json.id, schemaVersion: v, version: version ?? '1.0.0', name, furniture: [], materials: [], dependencies: [], blueprints: 0 };
  const description = text(json.description, 400), creator = text(json.creator, 40);
  if (description) m.description = description;
  if (creator) m.creator = creator;
  if (typeof json.releasedAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(json.releasedAt)) m.releasedAt = json.releasedAt.slice(0, 10);
  if (typeof json.gameVersion === 'string' && PACK_VERSION.test(json.gameVersion)) m.gameVersion = json.gameVersion;
  let cover = typeof json.cover === 'string' ? json.cover : undefined;
  if (json.collection !== undefined) {
    const raw = isObj(json.collection) ? json.collection : {};
    const c = sanitizeCollection({ color: '#f4a7b9', ...raw, cover: undefined, items: undefined, demoRoom: undefined, archived: undefined });
    if (!c) err('collection 需要 id 與 name');
    else {
      m.collection = { ...c, version: m.version };
      if (m.creator && !c.creator) m.collection.creator = m.creator;
      if (m.releasedAt && !c.releasedAt) m.collection.releasedAt = Date.parse(m.releasedAt) || undefined;
      if (!m.collection.releasedAt) delete m.collection.releasedAt;
      if (typeof raw.cover === 'string') cover ??= raw.cover;
    }
  }
  if (Array.isArray(json.furniture)) {
    for (const x of json.furniture.slice(0, PACK_LIMITS.items)) {
      const id = typeof x === 'string' ? x : isObj(x) && typeof x.id === 'string' ? x.id : '';
      if (!id) continue;
      const ver = isObj(x) && typeof x.version === 'number' && Number.isInteger(x.version) && x.version > 0 ? x.version : undefined;
      m.furniture.push(ver ? { id, version: ver } : { id });
    }
  }
  if (Array.isArray(json.materials)) m.materials = json.materials.filter((x): x is string => typeof x === 'string').slice(0, PACK_LIMITS.items);
  if (Array.isArray(json.dependencies)) {
    for (const d of json.dependencies.slice(0, 50)) {
      if (!isObj(d) || typeof d.id !== 'string' || !PACK_ID.test(d.id)) { err('dependencies 需要家具包 id'); continue; }
      const dep: PackManifest['dependencies'][number] = { id: d.id };
      const dn = text(d.name, 40);
      if (dn) dep.name = dn;
      if (typeof d.version === 'string' && PACK_VERSION.test(d.version)) dep.version = d.version;
      m.dependencies.push(dep);
    }
  }
  if (typeof json.demoRoom === 'string') m.demoRoom = json.demoRoom;
  if (Array.isArray(json.blueprints)) m.blueprints = json.blueprints.length;
  return { manifest: m, cover };
}

function readRoom(raw: unknown, where: string): PackRoom {
  const out: PackRoom = { where, id: isObj(raw) && typeof raw.id === 'string' ? raw.id : '', name: isObj(raw) && typeof raw.name === 'string' ? raw.name.slice(0, 40) : '', furniture: [], materials: [] };
  try {
    const room = sanitizeRoom(raw);
    // a pack room becomes a fresh room: player-only fields never travel
    delete room.thumbnail; delete room.snapshot; delete room.favorite; delete room.archived; delete room.categoryId; delete room.lastOpenedAt; delete room.origin;
    out.room = room;
    out.id = room.id;
    out.name = room.name;
    out.furniture = [...new Set(room.furnitureInstances.map((i) => i.furnitureId))];
    out.materials = [...new Set([...room.floorData.tiles, room.wallData.left.wallpaper, room.wallData.right.wallpaper])];
  } catch (e) {
    out.error = `不是有效的房間（${(e as Error).message}）`;
  }
  return out;
}

function readBlueprint(raw: unknown, where: string): PackBlueprint {
  const out: PackBlueprint = { where, id: isObj(raw) && typeof raw.id === 'string' ? raw.id.slice(0, 80) : '', name: isObj(raw) && typeof raw.name === 'string' ? raw.name.slice(0, 60) : '', furniture: [] };
  const bp = JSON.stringify(raw ?? null).length <= PACK_LIMITS.jsonBytes ? sanitizeBlueprint(raw) : undefined;
  if (!bp) {
    out.error = isObj(raw) && typeof raw.schemaVersion === 'number' && raw.schemaVersion > 1 ? '藍圖格式比這個版本新，請更新網站' : '不是有效的藍圖';
    return out;
  }
  // player-only fields never travel
  delete bp.favorite; delete bp.archived; delete bp.cover; delete bp.source;
  out.value = bp;
  out.id = bp.id;
  out.name = bp.name;
  out.furniture = [...new Set(bp.items.map((i) => i.furnitureId))];
  return out;
}

/** Finds the file a reference points at (relative to the JSON's folder, then by unique name). */
function findFile(ref: string, dir: string, byPath: Map<string, PackFile>): PackFile | undefined {
  const exact = byPath.get(norm(dir ? `${dir}/${ref}` : ref).toLowerCase()) ?? byPath.get(norm(ref).toLowerCase());
  if (exact) return exact;
  const name = baseOf(norm(ref)).toLowerCase();
  const hits = [...byPath.values()].filter((f) => baseOf(f.path).toLowerCase() === name);
  return hits.length === 1 ? hits[0] : undefined;
}

/** Finds an image by asset id (exported packs name files after it). */
function findByAsset(id: string, byPath: Map<string, PackFile>): PackFile | undefined {
  const hits = [...byPath.values()].filter((f) => baseOf(f.path).replace(/\.[a-z0-9]+$/i, '') === id);
  return hits.length === 1 ? hits[0] : undefined;
}

function readFurniture(e: RawEntry, byPath: Map<string, PackFile>, used: Set<string>): ImportItem {
  const item: ImportItem = { kind: 'furniture', where: e.where, id: '', name: '', issues: [], images: new Map(), review: [] };
  if (!isObj(e.raw)) {
    item.issues.push({ level: 'error', path: '', message: '家具定義必須是 JSON 物件' });
    return item;
  }
  const raw = JSON.parse(JSON.stringify(e.raw)) as Record<string, unknown>;
  item.id = typeof raw.id === 'string' ? raw.id : '';
  item.name = typeof raw.name === 'string' ? raw.name : '';
  const sizes = new Map<string, { w: number; h: number }>();

  const attach = (ref: unknown, path: string, byAsset?: string): string | undefined => {
    let f: PackFile | undefined;
    if (typeof ref === 'string' && isExternalRef(ref)) { item.issues.push({ level: 'error', path, message: EXTERNAL }); return undefined; }
    if (typeof ref === 'string' && ref) {
      f = findFile(ref, e.dir, byPath);
      if (!f) { item.issues.push({ level: 'error', path, message: `找不到圖片檔 ${ref}` }); return undefined; }
    } else if (byAsset) {
      f = findByAsset(byAsset, byPath);
      if (!f) { item.issues.push({ level: 'error', path, message: `缺少圖片檔（assetId ${byAsset} 沒有對應的檔案）` }); return undefined; }
    } else return undefined;
    used.add(f.path);
    const chk = checkImage(f);
    if (!chk.ok) { item.issues.push({ level: 'error', path, message: `${f.path}：${chk.message}` }); return undefined; }
    const key = FILE_PREFIX + f.path;
    item.images.set(key, f);
    sizes.set(key, { w: chk.w, h: chk.h });
    return key;
  };

  const fixViews = (views: unknown, base: string) => {
    if (!isObj(views)) return;
    for (const [r, v] of Object.entries(views)) {
      if (!isObj(v)) continue;
      const p = `${base}.${r}`;
      if (v.mirrorOf === undefined) {
        const hadRef = v.file !== undefined || typeof v.assetId === 'string';
        const key = attach(v.file, `${p}.file`, typeof v.assetId === 'string' ? v.assetId : undefined);
        delete v.file;
        if (key) v.assetId = key;
        else if (hadRef) v.assetId = `${FILE_PREFIX}missing`; // already reported above
      }
      if (isObj(v.source)) {
        const s = v.source;
        const key = attach(s.file, `${p}.source.file`, typeof s.original === 'string' ? s.original : undefined);
        delete s.file;
        if (key) s.original = key;
        else {
          delete v.source;
          item.issues = item.issues.filter((i) => i.path !== `${p}.source.file`);
          item.review.push(`${p}：沒有原始圖片，裁切與去背設定不保留`);
        }
      }
    }
  };
  if (isObj(raw.art) && raw.art.kind === 'image') fixViews(raw.art.views, 'art.views');
  if (Array.isArray(raw.variants)) raw.variants.forEach((v, i) => { if (isObj(v)) fixViews(v.views, `variants[${i}].views`); });

  const res = checkFurnitureDefinition(raw, { assets: (id) => id.startsWith(FILE_PREFIX) && id !== `${FILE_PREFIX}missing` });
  item.issues.push(...res.issues.filter((i) => !i.message.includes(`${FILE_PREFIX}missing`)));
  if (res.value && !item.issues.some((i) => i.level === 'error')) {
    item.value = res.value;
    item.review.push(...reviewFurniture(res.value, sizes));
  }
  return item;
}

function readMaterial(e: RawEntry, byPath: Map<string, PackFile>, used: Set<string>): ImportItem {
  const item: ImportItem = { kind: 'material', where: e.where, id: '', name: '', issues: [], images: new Map(), review: [] };
  if (!isObj(e.raw)) {
    item.issues.push({ level: 'error', path: '', message: '材質必須是 JSON 物件' });
    return item;
  }
  const raw = JSON.parse(JSON.stringify(e.raw)) as Record<string, unknown>;
  item.id = typeof raw.id === 'string' ? raw.id : '';
  item.name = typeof raw.name === 'string' ? raw.name : '';
  const take = (ref: unknown, path: string, asset?: string) => {
    if (typeof ref === 'string' && isExternalRef(ref)) { item.issues.push({ level: 'error', path, message: EXTERNAL }); return undefined; }
    const f = typeof ref === 'string' && ref ? findFile(ref, e.dir, byPath) : asset ? findByAsset(asset, byPath) : undefined;
    if (!f) { if (ref || asset) item.issues.push({ level: 'error', path, message: `找不到圖片檔 ${String(ref ?? asset)}` }); return undefined; }
    used.add(f.path);
    const chk = checkImage(f);
    if (!chk.ok) { item.issues.push({ level: 'error', path, message: `${f.path}：${chk.message}` }); return undefined; }
    item.images.set(FILE_PREFIX + f.path, f);
    return FILE_PREFIX + f.path;
  };
  const key = take(raw.file, 'file', typeof raw.assetId === 'string' ? raw.assetId : undefined);
  delete raw.file;
  raw.assetId = key ?? '';
  if (isObj(raw.source)) {
    const s = raw.source;
    const k = take(s.file, 'source.file', typeof s.original === 'string' ? s.original : undefined);
    delete s.file;
    if (k) s.original = k;
    else { delete raw.source; item.issues = item.issues.filter((i) => i.path !== 'source.file'); }
  }
  const hadErrors = item.issues.length > 0;
  const res = checkCustomMaterial(raw, { assets: (id) => id.startsWith(FILE_PREFIX) });
  item.issues.push(...res.issues.filter((i) => !(hadErrors && i.path === 'assetId')));
  if (res.value && !item.issues.some((i) => i.level === 'error')) item.value = res.value;
  return item;
}

/** Things a script cannot judge but a person should check. */
function reviewFurniture(d: FurnitureDefinition, sizes: Map<string, { w: number; h: number }>): string[] {
  const out: string[] = [];
  const check = (views: Partial<Record<Rotation, ImageView>> | undefined, base: string) => {
    for (const [r, v] of Object.entries(views ?? {}) as Array<[string, ImageView]>) {
      if (!v?.assetId) continue;
      const s = sizes.get(v.assetId);
      if (!s) continue;
      if (v.anchor.x < 0 || v.anchor.y < 0 || v.anchor.x > s.w || v.anchor.y > s.h) out.push(`${base}.${r}：錨點 (${v.anchor.x}, ${v.anchor.y}) 在圖片 ${s.w}×${s.h} 之外`);
      // drawn size vs. the reference template for this footprint and height
      // too small: well under the projected footprint + height box (rotations keep w + d);
      // too big: well over the brief's drawing template (which adds a grid ring / wall backdrop)
      const h = s.h * v.scale;
      const box = (d.footprint.w + d.footprint.d) * ENGINE.tileH / 2 + d.height * ENGINE.zPx;
      const t = referenceImage({ footprint: d.footprint, height: d.height, placementType: d.placementType, template: true, pxPerWorld: 1 / v.scale }, Number(r) as Rotation);
      if (h < box * 0.4 || h > t.height * t.scale * 1.3) out.push(`${base}.${r}：圖片高度和占地 / 高度設定差很多，請在工坊確認比例`);
    }
  };
  if (d.art.kind === 'image') {
    check(d.art.views, 'art.views');
    const missing = d.availableRotations.filter((r) => !(d.art as { views: Record<number, unknown> }).views[r]);
    if (missing.length) out.push(`方向 ${missing.join('、')} 沒有圖片`);
  }
  d.variants.forEach((v, i) => check(v.views, `variants[${i}].views`));
  if (d.functions?.length) out.push(`功能設定 ${d.functions.map((f) => f.functionId).join('、')}：只保存資料，不會執行任何程式`);
  if (d.surfaces.length && !d.collisionVolumes && d.surfaces.some((s) => s.z < d.height - 1e-6)) out.push('有低於頂部的承載面但沒有分層碰撞體，可能被自己的碰撞擋住');
  return out;
}

/** Placeholders to real asset ids (after the images are stored). */
export function replaceAssets<T>(value: T, map: Map<string, string>): T {
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return v.startsWith(FILE_PREFIX) ? map.get(v) ?? v : v;
    if (Array.isArray(v)) return v.map(walk);
    if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(value) as T;
}

export function summary(r: ImportReport) {
  const ok = r.items.filter((i) => i.value).length;
  return { ok, failed: r.items.length - ok, review: r.items.filter((i) => i.value && i.review.length > (i.duplicate ? 1 : 0)).length, duplicates: r.items.filter((i) => i.duplicate).length };
}

/** Plain text report (CLI and copy button). */
export function formatReport(r: ImportReport): string {
  const s = summary(r);
  const lines = [`成功 ${s.ok}・失敗 ${s.failed}・需人工檢查 ${s.review}・重複 ID ${s.duplicates}`];
  for (const e of r.fileErrors) lines.push(`✗ ${e.path || '(全部)'}：${e.message}`);
  for (const i of r.items) {
    lines.push(`${i.value ? (i.review.length ? '△' : '✓') : '✗'} ${i.name || '(未命名)'} [${i.id || '無 ID'}]  ${i.where}`);
    for (const x of i.issues) lines.push(`    ${x.level === 'error' ? '錯誤' : '提醒'} ${x.path || '(根)'}：${x.message}`);
    for (const x of i.review) lines.push(`    檢查 ${x}`);
  }
  if (r.unused.length) lines.push(`未使用的圖片：${r.unused.join('、')}`);
  if (r.ignored.length) lines.push(`略過的檔案：${r.ignored.join('、')}`);
  for (const b of r.blueprints) lines.push(`${b.value ? '✓' : '✗'} 藍圖 ${b.name || '(未命名)'} [${b.id || '無 ID'}]  ${b.where}${b.error ? `：${b.error}` : ''}`);
  for (const room of r.rooms) lines.push(`${room.room ? '✓' : '✗'} 房間 ${room.name || '(未命名)'} [${room.id || '無 ID'}]  ${room.where}${room.error ? `：${room.error}` : ''}`);
  return lines.join('\n');
}
