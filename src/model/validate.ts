/**
 * Defensive validation for anything coming from storage or imports.
 * Never executes imported content; unknown fields are dropped, bad values repaired or rejected.
 */
import { ENGINE } from '../engine/config';
import type { FurnitureInstance, RoomData, RoomOrigin, Rotation } from './types';
import { SCHEMA_VERSION } from './types';
import { DEFAULT_FLOOR, DEFAULT_WALLPAPER } from './room';

export class ImportError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, fallback: number) => (typeof v === 'number' && isFinite(v) ? v : fallback);
const str = (v: unknown, fallback: string, max = 200) => (typeof v === 'string' ? v.slice(0, max) : fallback);
const rot = (v: unknown): Rotation => ([0, 1, 2, 3].includes(v as number) ? (v as Rotation) : 0);
const ID_RE = /^[A-Za-z0-9_\-.:]{1,80}$/;

export function sanitizeInstance(v: unknown): FurnitureInstance | undefined {
  if (!isObj(v)) return undefined;
  const instanceId = str(v.instanceId, '');
  const furnitureId = str(v.furnitureId, '');
  if (!ID_RE.test(instanceId) || !ID_RE.test(furnitureId)) return undefined;
  const pos = isObj(v.position) ? v.position : {};
  const out: FurnitureInstance = {
    instanceId,
    furnitureId,
    rotation: rot(v.rotation),
    position: { x: num(pos.x, 0), y: num(pos.y, 0), z: Math.min(ENGINE.maxBuildHeight, Math.max(0, num(pos.z, 0))) },
  };
  if (typeof v.variant === 'string') out.variant = str(v.variant, '', 60);
  if (typeof v.parentInstanceId === 'string' && ID_RE.test(v.parentInstanceId)) {
    out.parentInstanceId = v.parentInstanceId;
    out.surfaceId = str(v.surfaceId, 'top', 60);
    const lp = isObj(v.localPosition) ? v.localPosition : {};
    out.localPosition = { x: num(lp.x, 0.5), y: num(lp.y, 0.5) };
  }
  if (isObj(v.customState)) out.customState = JSON.parse(JSON.stringify(v.customState));
  if (typeof v.groupId === 'string' && ID_RE.test(v.groupId)) out.groupId = v.groupId;
  return out;
}

/** Validates and repairs a room. Throws ImportError when it is not a room at all. */
export function sanitizeRoom(v: unknown): RoomData {
  if (!isObj(v)) throw new ImportError('not a room');
  const size = isObj(v.size) ? v.size : {};
  const w = Math.round(num(size.w, 8));
  const d = Math.round(num(size.d, 8));
  if (w < ENGINE.minRoomSize || d < ENGINE.minRoomSize || w > ENGINE.maxRoomSize || d > ENGINE.maxRoomSize) {
    throw new ImportError('room size out of range');
  }
  const id = str(v.id, '');
  if (!ID_RE.test(id)) throw new ImportError('bad room id');
  const floor = isObj(v.floorData) && Array.isArray(v.floorData.tiles) ? v.floorData.tiles : [];
  const tiles: string[] = [];
  for (let i = 0; i < w * d; i++) tiles.push(typeof floor[i] === 'string' ? (floor[i] as string).slice(0, 60) : DEFAULT_FLOOR);
  const wall = isObj(v.wallData) ? v.wallData : {};
  const side = (s: unknown) => {
    const o = isObj(s) ? s : {};
    return { wallpaper: str(o.wallpaper, DEFAULT_WALLPAPER, 60), visible: o.visible !== false };
  };
  const list = Array.isArray(v.furnitureInstances) ? v.furnitureInstances : [];
  if (list.length > 5000) throw new ImportError('too many items');
  const seen = new Set<string>();
  const insts: FurnitureInstance[] = [];
  for (const raw of list) {
    const inst = sanitizeInstance(raw);
    if (!inst || seen.has(inst.instanceId)) continue;
    seen.add(inst.instanceId);
    insts.push(inst);
  }
  // drop dangling parent links (keep the item, it falls back to the floor)
  for (const i of insts) {
    if (i.parentInstanceId && !seen.has(i.parentInstanceId)) {
      delete i.parentInstanceId;
      delete i.surfaceId;
      delete i.localPosition;
    }
  }
  const env = isObj(v.environmentSettings) ? v.environmentSettings : {};
  const bg = str(env.background, '#f6e7d6', 20);
  return {
    id,
    schemaVersion: SCHEMA_VERSION,
    name: str(v.name, '房間', 40) || '房間',
    size: { w, d },
    floorData: { tiles },
    wallData: {
      left: side(wall.left),
      right: side(wall.right),
      height: Math.min(6, Math.max(1.5, num(wall.height, ENGINE.wallHeight))),
    },
    furnitureInstances: insts,
    environmentSettings: {
      background: /^#[0-9a-fA-F]{3,8}$/.test(bg) ? bg : '#f6e7d6',
      ...(typeof env.exterior === 'string' && ID_RE.test(env.exterior) ? { exterior: env.exterior } : {}),
    },
    ...(isObj(v.functionState) && JSON.stringify(v.functionState).length < 64 * 1024 ? { functionState: JSON.parse(JSON.stringify(v.functionState)) } : {}),
    thumbnail: typeof v.thumbnail === 'string' && ID_RE.test(v.thumbnail) ? v.thumbnail : undefined,
    createdAt: num(v.createdAt, Date.now()),
    updatedAt: num(v.updatedAt, Date.now()),
    ...sanitizeWorldFields(v),
  };
}

const ORIGIN_KINDS: RoomOrigin['kind'][] = ['duplicate', 'template', 'import', 'snapshot', 'pack'];

/** MY WORLD fields (STAGE 4.1). Absent fields stay absent so old rooms round-trip unchanged. */
function sanitizeWorldFields(v: Record<string, unknown>): Partial<RoomData> {
  const out: Partial<RoomData> = {};
  if (typeof v.categoryId === 'string' && ID_RE.test(v.categoryId)) out.categoryId = v.categoryId;
  if (Array.isArray(v.tags)) {
    const tags = [...new Set(v.tags.filter((t): t is string => typeof t === 'string').map((t) => t.trim().slice(0, 20)).filter(Boolean))].slice(0, 12);
    if (tags.length) out.tags = tags;
  }
  if (v.favorite === true) out.favorite = true;
  if (v.archived === true) out.archived = true;
  if (isObj(v.camera)) {
    const c = v.camera;
    if ([c.x, c.y, c.zoom].every((n) => typeof n === 'number' && isFinite(n))) {
      out.camera = { x: c.x as number, y: c.y as number, zoom: Math.min(10, Math.max(0.1, c.zoom as number)) };
    }
  }
  if (typeof v.lastOpenedAt === 'number' && isFinite(v.lastOpenedAt)) out.lastOpenedAt = v.lastOpenedAt;
  if (isObj(v.origin) && ORIGIN_KINDS.includes(v.origin.kind as RoomOrigin['kind'])) {
    const o = v.origin;
    out.origin = { kind: o.kind as RoomOrigin['kind'], at: num(o.at, 0) };
    if (typeof o.from === 'string' && ID_RE.test(o.from)) out.origin.from = o.from;
    if (typeof o.name === 'string') out.origin.name = o.name.slice(0, 40);
  }
  if (isObj(v.snapshot) && typeof v.snapshot.of === 'string' && ID_RE.test(v.snapshot.of)) {
    out.snapshot = { of: v.snapshot.of, at: num(v.snapshot.at, 0) };
    if (typeof v.snapshot.label === 'string' && v.snapshot.label.trim()) out.snapshot.label = v.snapshot.label.trim().slice(0, 40);
  }
  return out;
}

/** Upgrades stored rooms to the current schema (v1 is current). */
export function migrateRoom(r: RoomData): RoomData {
  if (r.schemaVersion === SCHEMA_VERSION) return r;
  return sanitizeRoom(r);
}

/** Parses a JSON room export. */
export function parseRoomJson(text: string): RoomData {
  if (text.length > 20 * 1024 * 1024) throw new ImportError('file too large');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ImportError('invalid json');
  }
  const room = isObj(data) && data.kind === 'pocket-rooms/room' ? data.room : data;
  return sanitizeRoom(room);
}
