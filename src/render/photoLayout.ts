/**
 * PHOTO STUDIO layout (STAGE 4.5), pure geometry so it can be tested:
 *
 * - canvas ratio (the output picture) is chosen separately from the camera view;
 * - a style decides where the room picture sits inside the canvas (the "photo box") and where
 *   its text goes;
 * - the camera frame always has the photo box's aspect, and the room is fitted into it
 *   (contain + centred), never stretched;
 * - output size comes from a long-edge resolution and is checked against what the device can
 *   draw (GPU texture limit, canvas edge and area) with a usable lower suggestion.
 */

export type PhotoRatioId = 'auto' | '1:1' | '4:5' | '16:9' | '9:16' | 'postcard-l' | 'postcard-p' | 'a4-l' | 'a4-p' | 'custom';

/** Width / height of each ratio (auto: follows the room, custom: from the player). */
export const PHOTO_RATIOS: Array<{ id: PhotoRatioId; name: string; w?: number; h?: number }> = [
  { id: 'auto', name: '符合房間' },
  { id: '1:1', name: '1:1', w: 1, h: 1 },
  { id: '4:5', name: '4:5', w: 4, h: 5 },
  { id: '16:9', name: '16:9', w: 16, h: 9 },
  { id: '9:16', name: '9:16', w: 9, h: 16 },
  { id: 'postcard-l', name: '明信片橫式', w: 148, h: 100 },
  { id: 'postcard-p', name: '明信片直式', w: 100, h: 148 },
  { id: 'a4-l', name: 'A4 橫式', w: 297, h: 210 },
  { id: 'a4-p', name: 'A4 直式', w: 210, h: 297 },
  { id: 'custom', name: '自訂' },
];

export type PhotoStyle = 'plain' | 'transparent' | 'miniature' | 'postcard' | 'card' | 'catalog';
export const PHOTO_STYLES: PhotoStyle[] = ['plain', 'transparent', 'miniature', 'postcard', 'card', 'catalog'];

export interface PhotoInfo {
  title?: string;
  roomName?: boolean;
  date?: boolean;
  collections?: boolean;
  note?: string;
}

/** Long edge of the finished picture in px. */
export const RESOLUTION_PRESETS = [{ id: 1, edge: 1600 }, { id: 2, edge: 3200 }, { id: 4, edge: 6400 }] as const;
export const CUSTOM_EDGE = { min: 320, max: 12000 };

export interface Size { w: number; h: number }
export interface Box { x: number; y: number; w: number; h: number }

/** Aspect (w / h) of the canvas. `auto` follows the content (the room) itself. */
export function ratioAspect(id: PhotoRatioId, content: Size, custom?: Size): number {
  if (id === 'auto') return content.w / Math.max(1e-6, content.h);
  if (id === 'custom') return custom && custom.w > 0 && custom.h > 0 ? custom.w / custom.h : 1;
  const r = PHOTO_RATIOS.find((x) => x.id === id)!;
  return r.w! / r.h!;
}

/** Output size for a long edge and an aspect (both edges at least 1 px). */
export function outputSize(edge: number, aspect: number): Size {
  const e = Math.max(1, Math.round(edge));
  return aspect >= 1 ? { w: e, h: Math.max(1, Math.round(e / aspect)) } : { w: Math.max(1, Math.round(e * aspect)), h: e };
}

/**
 * The smallest box with `aspect` that contains `content` with `pad` around it, centred on the
 * content. Used for the camera frame: the room is never stretched, extra room is background.
 */
export function fitFrame(content: Box, aspect: number, pad = 0): Box {
  const w0 = content.w + pad * 2, h0 = content.h + pad * 2;
  let w = w0, h = h0;
  if (w / h > aspect) h = w / aspect;
  else w = h * aspect;
  return { x: content.x + content.w / 2 - w / 2, y: content.y + content.h / 2 - h / 2, w, h };
}

/** The largest box with `aspect` inside `outer`, centred (camera frame shown over the screen). */
export function insetFrame(outer: Box, aspect: number): Box {
  let w = outer.w, h = outer.w / aspect;
  if (h > outer.h) { h = outer.h; w = h * aspect; }
  return { x: outer.x + (outer.w - w) / 2, y: outer.y + (outer.h - h) / 2, w, h };
}

export interface DeviceLimits {
  /** WebGL MAX_TEXTURE_SIZE: the room render may not be larger than this per edge. */
  texture: number;
  /** Largest canvas edge. */
  edge: number;
  /** Largest canvas area (px). */
  area: number;
}

/**
 * Conservative limits. Phones and tablets get the 16.7 Mpx canvas cap of mobile Safari; on
 * computers the area is kept to what a few copies of the picture (room render, finished
 * picture, encoder) can use without exhausting memory: 48 Mpx, less with little memory
 * (`memoryGB` from navigator.deviceMemory when the browser tells).
 */
export function deviceLimits(texture: number, mobile: boolean, memoryGB?: number): DeviceLimits {
  const low = memoryGB !== undefined && memoryGB > 0 && memoryGB <= 4;
  const area = mobile ? 16_777_216 : low ? 24_000_000 : 48_000_000;
  return { texture: Math.max(1024, texture || 4096), edge: mobile ? 4096 : 16384, area };
}

/**
 * Whether a picture of `size` (with its room part `photo`) can be made on this device, and the
 * largest long edge that can when it cannot.
 */
export function checkSize(size: Size, photo: Size, limits: DeviceLimits): { ok: boolean; maxEdge: number } {
  const edge = Math.max(size.w, size.h);
  const kEdge = limits.edge / edge;
  const kArea = Math.sqrt(limits.area / (size.w * size.h));
  const kTex = limits.texture / Math.max(photo.w, photo.h);
  const k = Math.min(kEdge, kArea, kTex);
  return { ok: k >= 1, maxEdge: Math.max(CUSTOM_EDGE.min, Math.floor(Math.min(edge, edge * k))) };
}

export interface StyleLayout {
  /** Where the room picture goes. */
  photo: Box;
  /** Corner radius of the room picture (0 = none). */
  radius: number;
  /** Text area under / beside the picture (absent: the style shows no text). */
  text?: Box;
  /** Furniture strip (catalog style). */
  strip?: Box;
  /** Card / frame drawn behind the picture. */
  card?: Box;
}

/**
 * Where the room picture and text go for a style on a W × H canvas. `hasText` / `hasStrip` say
 * whether there is anything to put there (no empty boxes are reserved otherwise).
 */
export function styleLayout(style: PhotoStyle, W: number, H: number, opts: { hasText: boolean; hasStrip?: boolean }): StyleLayout {
  const u = Math.min(W, H);
  const portrait = H > W * 1.05;
  switch (style) {
    case 'plain':
    case 'transparent': {
      if (!opts.hasText || style === 'transparent') return { photo: { x: 0, y: 0, w: W, h: H }, radius: 0 };
      const th = Math.round(u * 0.14);
      return { photo: { x: 0, y: 0, w: W, h: H - th }, radius: 0, text: { x: u * 0.05, y: H - th, w: W - u * 0.1, h: th } };
    }
    case 'miniature': {
      // the diorama floats on a soft table top: a little more air at the bottom for its shadow
      const m = u * 0.06;
      const th = opts.hasText ? Math.round(u * 0.12) : 0;
      const photo = { x: m, y: m, w: W - m * 2, h: H - m * 2.6 - th };
      return { photo, radius: 0, text: th ? { x: m, y: H - m - th, w: W - m * 2, h: th } : undefined };
    }
    case 'postcard': {
      const m = u * 0.045;
      if (!opts.hasText) return { photo: { x: m, y: m, w: W - m * 2, h: H - m * 2 }, radius: u * 0.012, card: { x: 0, y: 0, w: W, h: H } };
      if (portrait) {
        const th = Math.round(H * 0.2);
        return { photo: { x: m, y: m, w: W - m * 2, h: H - m * 2 - th }, radius: u * 0.012, text: { x: m, y: H - m - th, w: W - m * 2, h: th }, card: { x: 0, y: 0, w: W, h: H } };
      }
      const tw = Math.round(W * 0.3);
      return { photo: { x: m, y: m, w: W - m * 3 - tw, h: H - m * 2 }, radius: u * 0.012, text: { x: W - m - tw, y: m, w: tw, h: H - m * 2 }, card: { x: 0, y: 0, w: W, h: H } };
    }
    case 'card': {
      const m = u * 0.06;
      const card = { x: m, y: m, w: W - m * 2, h: H - m * 2 };
      const pad = u * 0.035;
      const th = Math.round(Math.max(u * 0.16, card.h * 0.2));
      return {
        card,
        photo: { x: card.x + pad, y: card.y + pad, w: card.w - pad * 2, h: card.h - pad * 2 - th },
        radius: u * 0.025,
        text: { x: card.x + pad, y: card.y + card.h - th - pad * 0.4, w: card.w - pad * 2, h: th },
      };
    }
    case 'catalog': {
      const m = u * 0.05;
      const th = opts.hasText ? Math.round(u * 0.12) : 0;
      // strip height follows the short edge: continuous across landscape / portrait
      const sh = opts.hasStrip ? Math.round(u * 0.26) : 0;
      const top = m + th;
      return {
        text: th ? { x: m, y: m, w: W - m * 2, h: th } : undefined,
        photo: { x: m, y: top, w: W - m * 2, h: H - top - m - (sh ? sh + m * 0.6 : 0) },
        strip: sh ? { x: m, y: H - m - sh, w: W - m * 2, h: sh } : undefined,
        radius: u * 0.015,
      };
    }
  }
}

/** Canvas aspect for `auto`: the room part keeps the room's own aspect, the rest is added around it. */
export function autoCanvasAspect(style: PhotoStyle, roomAspect: number, opts: { hasText: boolean; hasStrip?: boolean }): number {
  // solve numerically: the photo box of a canvas with aspect a should have the room aspect
  let lo = 0.2, hi = 5;
  for (let i = 0; i < 40; i++) {
    const a = (lo + hi) / 2;
    const s = outputSize(1000, a);
    const l = styleLayout(style, s.w, s.h, opts);
    if (l.photo.w / l.photo.h > roomAspect) hi = a;
    else lo = a;
  }
  return (lo + hi) / 2;
}
