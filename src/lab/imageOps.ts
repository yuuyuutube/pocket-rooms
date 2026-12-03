/**
 * Pure image processing for the lab (no DOM: testable, usable from the CLI).
 * Non-destructive: the original stays untouched and the recipe is replayed.
 * Order: key colour -> flip -> crop -> pad. Anchors live in processed px and are
 * re-mapped through the original whenever the recipe changes, so cropping never moves
 * a piece of furniture in the room.
 */
import type { ImageRecipe } from '../model/types';

export interface Rgba {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

export interface Rect { x: number; y: number; w: number; h: number }

export function blank(w: number, h: number): Rgba {
  return { w, h, data: new Uint8ClampedArray(w * h * 4) };
}

const hexRgb = (hex: string): [number, number, number] => {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Clears pixels within `tolerance` (0–255, max channel distance) of `color`, with a soft edge. */
export function keyColor(img: Rgba, color: string, tolerance: number): Rgba {
  const [r, g, b] = hexRgb(color);
  const out = { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) };
  const soft = Math.max(1, tolerance * 0.35);
  for (let i = 0; i < out.data.length; i += 4) {
    const d = Math.max(Math.abs(out.data[i] - r), Math.abs(out.data[i + 1] - g), Math.abs(out.data[i + 2] - b));
    if (d <= tolerance) out.data[i + 3] = 0;
    else if (d <= tolerance + soft) out.data[i + 3] = Math.round(out.data[i + 3] * ((d - tolerance) / soft));
  }
  return out;
}

export function flipX(img: Rgba): Rgba {
  const out = blank(img.w, img.h);
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const s = (y * img.w + x) * 4, t = (y * img.w + (img.w - 1 - x)) * 4;
      out.data[t] = img.data[s]; out.data[t + 1] = img.data[s + 1]; out.data[t + 2] = img.data[s + 2]; out.data[t + 3] = img.data[s + 3];
    }
  }
  return out;
}

/** Crop (the rect may extend outside: those pixels are transparent). */
export function crop(img: Rgba, r: Rect): Rgba {
  const out = blank(Math.max(1, r.w), Math.max(1, r.h));
  for (let y = 0; y < out.h; y++) {
    const sy = y + r.y;
    if (sy < 0 || sy >= img.h) continue;
    for (let x = 0; x < out.w; x++) {
      const sx = x + r.x;
      if (sx < 0 || sx >= img.w) continue;
      const s = (sy * img.w + sx) * 4, t = (y * out.w + x) * 4;
      out.data[t] = img.data[s]; out.data[t + 1] = img.data[s + 1]; out.data[t + 2] = img.data[s + 2]; out.data[t + 3] = img.data[s + 3];
    }
  }
  return out;
}

export function pad(img: Rgba, n: number): Rgba {
  return n > 0 ? crop(img, { x: -n, y: -n, w: img.w + n * 2, h: img.h + n * 2 }) : img;
}

/** Bounding box of pixels with alpha > threshold; undefined when fully transparent. */
export function opaqueBounds(img: Rgba, threshold = 8): Rect | undefined {
  let x0 = img.w, y0 = img.h, x1 = -1, y1 = -1;
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      if (img.data[(y * img.w + x) * 4 + 3] > threshold) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? undefined : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** True when the image has any partially or fully transparent pixel. */
export function hasTransparency(img: Rgba): boolean {
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i] < 255) return true;
  return false;
}

/** Most common colour of the four corners (a good guess for a flat background). */
export function cornerColor(img: Rgba): string {
  const at = (x: number, y: number) => {
    const i = (y * img.w + x) * 4;
    return '#' + [img.data[i], img.data[i + 1], img.data[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('');
  };
  const cs = [at(0, 0), at(img.w - 1, 0), at(0, img.h - 1), at(img.w - 1, img.h - 1)];
  return cs.sort((a, b) => cs.filter((c) => c === b).length - cs.filter((c) => c === a).length)[0];
}

/** Replays a recipe on the original pixels. */
export function applyRecipe(original: Rgba, r: ImageRecipe): Rgba {
  let img = original;
  if (r.key) img = keyColor(img, r.key.color, r.key.tolerance);
  if (r.flipX) img = flipX(img);
  if (r.crop) img = crop(img, r.crop);
  if (r.pad) img = pad(img, r.pad);
  return img;
}

/** Size of the processed image without processing it. */
export function processedSize(r: ImageRecipe): { w: number; h: number } {
  const w = r.crop ? r.crop.w : r.w, h = r.crop ? r.crop.h : r.h;
  return { w: w + (r.pad ?? 0) * 2, h: h + (r.pad ?? 0) * 2 };
}

/** Processed px -> original px (inverse of the recipe geometry). */
export function toOriginal(p: { x: number; y: number }, r: ImageRecipe): { x: number; y: number } {
  let x = p.x - (r.pad ?? 0), y = p.y - (r.pad ?? 0);
  if (r.crop) { x += r.crop.x; y += r.crop.y; }
  if (r.flipX) x = r.w - x;
  return { x, y };
}

/** Original px -> processed px. */
export function fromOriginal(p: { x: number; y: number }, r: ImageRecipe): { x: number; y: number } {
  let x = p.x, y = p.y;
  if (r.flipX) x = r.w - x;
  if (r.crop) { x -= r.crop.x; y -= r.crop.y; }
  return { x: x + (r.pad ?? 0), y: y + (r.pad ?? 0) };
}

/** Moves an anchor from one recipe to another so the furniture stays where it was in the room. */
export function remapAnchor(anchor: { x: number; y: number }, from: ImageRecipe, to: ImageRecipe) {
  const o = toOriginal(anchor, from);
  const p = fromOriginal(o, to);
  return { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 };
}

/**
 * Recipe that trims transparent edges (on top of the current key/flip), leaving `margin` px.
 * Returns the recipe unchanged when the image is fully transparent.
 */
export function trimRecipe(original: Rgba, r: ImageRecipe, margin = 2): ImageRecipe {
  let img = original;
  if (r.key) img = keyColor(img, r.key.color, r.key.tolerance);
  if (r.flipX) img = flipX(img);
  const b = opaqueBounds(img);
  if (!b) return r;
  return { ...r, crop: b, pad: margin };
}

/** Image header sniffing (PNG / WebP / JPEG): type and pixel size without decoding. */
export function imageHeader(bytes: Uint8Array): { type: 'image/png' | 'image/webp' | 'image/jpeg'; w: number; h: number } | undefined {
  const u32 = (o: number) => ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
  const le16 = (o: number) => bytes[o] | (bytes[o + 1] << 8);
  const le24 = (o: number) => bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16);
  if (bytes.length > 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { type: 'image/png', w: u32(16), h: u32(20) };
  }
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (bytes.length > 30 && tag(0) === 'RIFF' && tag(8) === 'WEBP') {
    const kind = tag(12);
    if (kind === 'VP8X') return { type: 'image/webp', w: le24(24) + 1, h: le24(27) + 1 };
    if (kind === 'VP8L') {
      const b = (bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24)) >>> 0;
      return { type: 'image/webp', w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 };
    }
    if (kind === 'VP8 ') return { type: 'image/webp', w: le16(26) & 0x3fff, h: le16(28) & 0x3fff };
  }
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let o = 2;
    while (o + 9 < bytes.length) {
      if (bytes[o] !== 0xff) return undefined;
      const m = bytes[o + 1];
      const len = (bytes[o + 2] << 8) | bytes[o + 3];
      if (m >= 0xc0 && m <= 0xc3) return { type: 'image/jpeg', h: (bytes[o + 5] << 8) | bytes[o + 6], w: (bytes[o + 7] << 8) | bytes[o + 8] };
      o += 2 + len;
    }
  }
  return undefined;
}
