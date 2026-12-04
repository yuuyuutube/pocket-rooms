/**
 * PHOTO ALBUM records (STAGE 4.5). A photo is an independent image snapshot: the picture is its
 * own asset, so rearranging the room later never changes it. The record keeps where it came
 * from and how it was taken (to take a similar one again), not a copy of the room.
 */
import { PHOTO_RATIOS, PHOTO_STYLES, type PhotoInfo, type PhotoRatioId, type PhotoStyle } from '../render/photoLayout';

export const PHOTO_LIMITS = { name: 60, tags: 20, tag: 24, note: 200, title: 60 };

export interface PhotoSettings {
  style: PhotoStyle;
  ratio: PhotoRatioId;
  custom?: { w: number; h: number };
  /** auto: the whole room fitted; view: the frame the player set with the camera. */
  framing: 'auto' | 'view';
  /** Long edge in px. */
  edge: number;
  /** '#rrggbb', 'room' (the room's own background colour) or null (transparent). */
  background: string | null;
  walls: { left: boolean; right: boolean };
  exterior: boolean;
  info: PhotoInfo;
  /** Camera when taken (zoom relative to fitting the room, centre in world px). */
  camera?: { zoom: number; x: number; y: number };
}

export interface PhotoRecord {
  id: string;
  name: string;
  tags: string[];
  createdAt: number;
  /** The picture (asset id) and a small preview (asset id). */
  image: string;
  thumb: string;
  width: number;
  height: number;
  /** Bytes of image + thumb (storage view). */
  bytes: number;
  type: string;
  /** Where it was taken (the room may have changed or be gone since). */
  room?: { id: string; name: string };
  settings: PhotoSettings;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v: unknown, fallback: number) => (typeof v === 'number' && isFinite(v) ? v : fallback);
const ID_RE = /^[A-Za-z0-9_\-.:]{1,80}$/;
const COLOR_RE = /^#[0-9a-f]{6}$/i;

export function defaultPhotoSettings(): PhotoSettings {
  return { style: 'plain', ratio: 'auto', framing: 'auto', edge: 3200, background: 'room', walls: { left: true, right: true }, exterior: true, info: {} };
}

export function sanitizePhotoSettings(v: unknown): PhotoSettings {
  const o = isObj(v) ? v : {};
  const style = PHOTO_STYLES.includes(o.style as PhotoStyle) ? (o.style as PhotoStyle) : 'plain';
  const ratio = PHOTO_RATIOS.some((r) => r.id === o.ratio) ? (o.ratio as PhotoRatioId) : 'auto';
  const out: PhotoSettings = {
    style,
    ratio,
    framing: o.framing === 'view' ? 'view' : 'auto',
    edge: Math.max(64, Math.min(20000, Math.round(num(o.edge, 3200)))),
    background: o.background === undefined ? 'room' : typeof o.background === 'string' && (COLOR_RE.test(o.background) || o.background === 'room') ? o.background : null,
    walls: { left: !(isObj(o.walls) && o.walls.left === false), right: !(isObj(o.walls) && o.walls.right === false) },
    exterior: o.exterior !== false,
    info: {},
  };
  if (ratio === 'custom' && isObj(o.custom)) {
    const w = num(o.custom.w, 1), h = num(o.custom.h, 1);
    if (w > 0 && h > 0 && w / h < 20 && h / w < 20) out.custom = { w: Math.round(w * 100) / 100, h: Math.round(h * 100) / 100 };
  }
  if (isObj(o.info)) {
    const i = o.info;
    const title = str(i.title, PHOTO_LIMITS.title);
    const note = str(i.note, PHOTO_LIMITS.note);
    if (title) out.info.title = title;
    if (note) out.info.note = note;
    if (i.roomName === true) out.info.roomName = true;
    if (i.date === true) out.info.date = true;
    if (i.collections === true) out.info.collections = true;
  }
  if (isObj(o.camera)) {
    const z = num(o.camera.zoom, 1);
    if (z > 0.01 && z < 100) out.camera = { zoom: z, x: num(o.camera.x, 0), y: num(o.camera.y, 0) };
  }
  return out;
}

/** Validates a stored / imported photo record; undefined when unusable. */
export function sanitizePhoto(v: unknown): PhotoRecord | undefined {
  if (!isObj(v)) return undefined;
  const id = str(v.id, 80), image = str(v.image, 80), thumb = str(v.thumb, 80);
  if (!ID_RE.test(id) || !ID_RE.test(image) || !ID_RE.test(thumb)) return undefined;
  const out: PhotoRecord = {
    id,
    name: str(v.name, PHOTO_LIMITS.name) || '照片',
    tags: Array.isArray(v.tags) ? [...new Set(v.tags.map((t) => str(t, PHOTO_LIMITS.tag)).filter(Boolean))].slice(0, PHOTO_LIMITS.tags) : [],
    createdAt: num(v.createdAt, Date.now()),
    image,
    thumb,
    width: Math.max(1, Math.round(num(v.width, 1))),
    height: Math.max(1, Math.round(num(v.height, 1))),
    bytes: Math.max(0, Math.round(num(v.bytes, 0))),
    type: v.type === 'image/webp' ? 'image/webp' : 'image/png',
    settings: sanitizePhotoSettings(v.settings),
  };
  if (isObj(v.room) && typeof v.room.id === 'string' && ID_RE.test(v.room.id)) out.room = { id: v.room.id, name: str(v.room.name, 80) };
  return out;
}
