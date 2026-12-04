/**
 * PHOTO STUDIO shot planning (STAGE 4.5). One plan drives both the frame shown over the room
 * and the capture, so what the player sees framed is what the picture contains:
 *
 *   canvas aspect (ratio, or the room's own for `auto`) → output size from the long edge →
 *   style layout (photo box, text, strip) → camera frame with the photo box's aspect.
 *
 * Auto framing fits the whole room into the photo box (never stretched); view framing takes
 * whatever the camera shows inside the photo box on screen.
 */
import type { Studio } from '../../studio/studio';
import { seriesOf } from '../../model/collection';
import type { PhotoSettings } from '../../model/photo';
import { autoCanvasAspect, checkSize, deviceLimits, fitFrame, insetFrame, outputSize, ratioAspect, styleLayout, type Box, type DeviceLimits, type Size, type StyleLayout } from '../../render/photoLayout';
import { composePhoto, hasText, type ComposeText } from '../../render/photoCompose';
import { canvasToBlob, clientBoxToWorld, maxTextureSize, renderRoomPicture, roomBox } from '../../render/photo';
import { formatDate } from '../world/common';
import { furnitureThumb, imageThumb } from '../thumbs';

export interface ShotPlan {
  /** Output picture size. */
  size: Size;
  aspect: number;
  layout: StyleLayout;
  /** Room picture size in px (the photo box, rounded). */
  photo: Size;
  /** Where the canvas and its photo box are on screen (client px). */
  canvasClient: Box;
  photoClient: Box;
  /** Camera frame in world px (photo box aspect). */
  frame: Box;
  text: ComposeText;
  strip: string[];
  background: string | null;
  check: { ok: boolean; maxEdge: number };
  /** The room inside the picture (0..1), auto framing only. */
  content?: Box;
}

const STRIP_MAX = 8;

export function photoLimits(studio: Studio): DeviceLimits {
  const mobile = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return deviceLimits(maxTextureSize(studio.scene), mobile, memory);
}

/** Text the picture shows (only what the player turned on). */
export function shotText(studio: Studio, s: PhotoSettings, now = Date.now()): ComposeText {
  const room = studio.state.room;
  const meta: string[] = [];
  if (s.info.roomName && room.name) meta.push(room.name);
  if (s.info.date) meta.push(formatDate(now));
  if (s.info.collections) {
    const names = roomSeries(studio).map((c) => c.name);
    if (names.length) meta.push(names.join(' · '));
  }
  return { title: s.info.title || undefined, meta, note: s.info.note || undefined };
}

/** Series used in the room, most used first. */
export function roomSeries(studio: Studio) {
  const catalog = studio.catalog;
  const count = new Map<string, number>();
  const live = catalog.liveCollections();
  for (const inst of studio.state.room.furnitureInstances) {
    const def = catalog.get(inst.furnitureId);
    if (!def) continue;
    for (const c of seriesOf(def, live)) count.set(c.id, (count.get(c.id) ?? 0) + 1);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => catalog.collection(id)!).filter(Boolean);
}

/** Furniture of the room for the catalog strip: distinct pieces, most used first. */
function stripIds(studio: Studio): string[] {
  const catalog = studio.catalog;
  const count = new Map<string, number>();
  for (const inst of studio.state.room.furnitureInstances) if (catalog.get(inst.furnitureId)) count.set(inst.furnitureId, (count.get(inst.furnitureId) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, STRIP_MAX).map(([id]) => id);
}

export function resolveBackground(studio: Studio, s: PhotoSettings): string | null {
  if (s.style === 'transparent') return null;
  if (s.background === 'room') return studio.state.room.environmentSettings.background;
  return s.background;
}

/**
 * Plans a shot. `stage` is the screen area the frame may use (client px, inside the photo bar
 * and the edges).
 */
export function planShot(studio: Studio, s: PhotoSettings, stage: Box, limits: DeviceLimits): ShotPlan | undefined {
  const scene = studio.scene;
  const box = roomBox(scene, s.exterior);
  if (!box || stage.w < 20 || stage.h < 20) return undefined;
  const text = s.style === 'transparent' ? { meta: [] } : shotText(studio, s);
  const strip = s.style === 'catalog' ? stripIds(studio) : [];
  const opts = { hasText: hasText(text), hasStrip: strip.length > 0 };
  const content = s.framing === 'auto' ? { w: box.w, h: box.h } : { w: stage.w, h: stage.h };
  const aspect = s.ratio === 'auto' ? autoCanvasAspect(s.style, content.w / content.h, opts) : ratioAspect(s.ratio, content, s.custom);
  const size = outputSize(s.edge, aspect);
  const layout = styleLayout(s.style, size.w, size.h, opts);
  const photo = { w: Math.max(1, Math.round(layout.photo.w)), h: Math.max(1, Math.round(layout.photo.h)) };
  const canvasClient = insetFrame(stage, size.w / size.h);
  const k = canvasClient.w / size.w;
  const photoClient = { x: canvasClient.x + layout.photo.x * k, y: canvasClient.y + layout.photo.y * k, w: layout.photo.w * k, h: layout.photo.h * k };
  const frame = s.framing === 'auto' ? fitFrame(box, photo.w / photo.h) : clientBoxToWorld(scene, photoClient);
  const inside = s.framing === 'auto' ? { x: (box.x - frame.x) / frame.w, y: (box.y - frame.y) / frame.h, w: box.w / frame.w, h: box.h / frame.h } : undefined;
  return { size, aspect, layout, photo, canvasClient, photoClient, frame, text, strip, background: resolveBackground(studio, s), check: checkSize(size, photo, limits), content: inside };
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((ok, fail) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => fail(new Error('image failed'));
    i.src = src;
  });
}

async function stripItems(studio: Studio, ids: string[]) {
  const catalog = studio.catalog;
  return Promise.all(ids.map(async (id) => {
    const def = catalog.get(id)!;
    const src = def.art.kind === 'image' ? await imageThumb(def, undefined, undefined, 512) : furnitureThumb(def);
    const image = src ? await loadImage(src).catch(() => undefined) : undefined;
    return { image, name: def.name };
  }));
}

/** Renders the planned picture. Throws when the device cannot make a canvas this large. */
export async function takeShot(studio: Studio, s: PhotoSettings, plan: ShotPlan): Promise<HTMLCanvasElement> {
  if (!plan.check.ok) throw new Error('size');
  const room = await renderRoomPicture(studio.scene, plan.frame, plan.photo.w, plan.photo.h, { includeExterior: s.exterior });
  try {
    const out = document.createElement('canvas');
    out.width = plan.size.w;
    out.height = plan.size.h;
    if (!out.getContext('2d')) throw new Error('size');
    composePhoto(out, {
      room,
      style: s.style,
      background: plan.background,
      text: plan.text,
      strip: plan.strip.length ? await stripItems(studio, plan.strip) : undefined,
      font: getComputedStyle(document.body).fontFamily,
      content: plan.content,
    });
    return out;
  } finally {
    room.width = 0;
    room.height = 0;
  }
}

/** A downsized copy (album preview, covers). WebP where the browser encodes it, else PNG. */
export async function shrink(src: CanvasImageSource & { width: number; height: number }, maxEdge: number, type = 'image/webp', quality = 0.86): Promise<Blob> {
  const k = Math.min(1, maxEdge / Math.max(src.width, src.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(src.width * k));
  c.height = Math.max(1, Math.round(src.height * k));
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, c.width, c.height);
  try {
    return await canvasToBlob(c, type, quality);
  } finally {
    c.width = 0;
    c.height = 0;
  }
}

/** Same as shrink for an image blob (covers made from album photos). */
export async function shrinkBlob(blob: Blob, maxEdge: number): Promise<Blob> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    return await shrink(Object.assign(img, { width: img.naturalWidth, height: img.naturalHeight }), maxEdge);
  } finally {
    URL.revokeObjectURL(url);
  }
}
