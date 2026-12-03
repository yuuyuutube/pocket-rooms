/**
 * Floor / wallpaper image operations (pure, no DOM): un-projecting an isometric diamond tile
 * into the flat square the room engine projects, seam and gap checks, average colour.
 */
import { blank, opaqueBounds, type Rect, type Rgba } from './imageOps';

/** Bilinear sample (premultiplied so transparent pixels do not darken edges). */
function sample(img: Rgba, x: number, y: number): [number, number, number, number] {
  const x0 = Math.max(0, Math.min(img.w - 1, Math.floor(x - 0.5)));
  const y0 = Math.max(0, Math.min(img.h - 1, Math.floor(y - 0.5)));
  const x1 = Math.min(img.w - 1, x0 + 1), y1 = Math.min(img.h - 1, y0 + 1);
  const fx = Math.max(0, Math.min(1, x - 0.5 - x0)), fy = Math.max(0, Math.min(1, y - 0.5 - y0));
  const out = [0, 0, 0, 0];
  const add = (px: number, py: number, wgt: number) => {
    const i = (py * img.w + px) * 4;
    const a = img.data[i + 3] / 255;
    out[0] += img.data[i] * a * wgt; out[1] += img.data[i + 1] * a * wgt; out[2] += img.data[i + 2] * a * wgt; out[3] += a * wgt;
  };
  add(x0, y0, (1 - fx) * (1 - fy)); add(x1, y0, fx * (1 - fy)); add(x0, y1, (1 - fx) * fy); add(x1, y1, fx * fy);
  const a = out[3];
  return a > 1e-6 ? [out[0] / a, out[1] / a, out[2] / a, a * 255] : [0, 0, 0, 0];
}

/**
 * Isometric diamond tile -> flat square (u along grid x, v along grid y), the inverse of the
 * engine's floor projection: screen = ((u − v)·W/2 + W/2, (u + v)·H/2) inside the diamond box.
 * `box` defaults to the visible pixels' bounds.
 */
export function unprojectIso(img: Rgba, size?: number, box?: Rect): Rgba {
  const b = box ?? opaqueBounds(img) ?? { x: 0, y: 0, w: img.w, h: img.h };
  const n = size ?? Math.max(32, Math.min(1024, Math.round(b.w * 0.6)));
  const out = blank(n, n);
  // sample a little inside the diamond: its anti-aliased outline must not become see-through gaps
  const e = Math.min(0.02, 1.5 / Math.max(1, b.h));
  const k = 1 - 2 * e;
  for (let Y = 0; Y < n; Y++) {
    for (let X = 0; X < n; X++) {
      const u = e + ((X + 0.5) / n) * k, v = e + ((Y + 0.5) / n) * k;
      const sx = b.x + ((u - v) * b.w) / 2 + b.w / 2;
      const sy = b.y + ((u + v) * b.h) / 2;
      const [r, g, bl, a] = sample(img, sx, sy);
      const i = (Y * n + X) * 4;
      out.data[i] = Math.round(r); out.data[i + 1] = Math.round(g); out.data[i + 2] = Math.round(bl); out.data[i + 3] = Math.round(a);
    }
  }
  return out;
}

/** True when a picture looks like a diamond tile (corners transparent, roughly 2:1 visible box). */
export function looksIsometric(img: Rgba): boolean {
  const b = opaqueBounds(img);
  if (!b) return false;
  const ratio = b.w / b.h;
  const corner = (x: number, y: number) => img.data[(y * img.w + x) * 4 + 3] < 16;
  const inset = (f: number) => [Math.round(b.x + b.w * f), Math.round(b.y + b.h * f), Math.round(b.x + b.w * (1 - f)) - 1, Math.round(b.y + b.h * (1 - f)) - 1];
  const [x0, y0, x1, y1] = inset(0.06);
  return ratio > 1.7 && ratio < 2.3 && corner(x0, y0) && corner(x1, y0) && corner(x0, y1) && corner(x1, y1);
}

export interface SeamReport {
  /** Mean colour difference (0–255) between opposite edges when the image repeats. */
  horizontal: number;
  vertical: number;
  /** Share of pixels that are not fully opaque (gaps in a floor or wall). */
  transparent: number;
}

/** How visible the joins will be when the image repeats edge to edge. */
export function seamReport(img: Rgba): SeamReport {
  const px = (x: number, y: number) => (y * img.w + x) * 4;
  const diff = (a: number, b: number) =>
    (Math.abs(img.data[a] - img.data[b]) + Math.abs(img.data[a + 1] - img.data[b + 1]) + Math.abs(img.data[a + 2] - img.data[b + 2])) / 3;
  let h = 0, v = 0, t = 0;
  for (let y = 0; y < img.h; y++) h += diff(px(0, y), px(img.w - 1, y));
  for (let x = 0; x < img.w; x++) v += diff(px(x, 0), px(x, img.h - 1));
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i] < 250) t++;
  return { horizontal: h / img.h, vertical: v / img.w, transparent: t / (img.w * img.h) };
}

/** Seam levels used by the lab (mean edge difference). */
export const SEAM_WARN = 28;

export function averageColor(img: Rgba): string {
  let r = 0, g = 0, b = 0, n = 0;
  const step = Math.max(1, Math.floor((img.w * img.h) / 4096));
  for (let p = 0; p < img.w * img.h; p += step) {
    const i = p * 4;
    if (img.data[i + 3] < 128) continue;
    r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; n++;
  }
  if (!n) return '#e8d8c8';
  const h = (x: number) => Math.round(x / n).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

/**
 * Makes an image tile seamlessly by mirroring it (2w x 2h): a quick fix for photos whose
 * edges do not match. The result always repeats without a visible join.
 */
export function mirrorTile(img: Rgba): Rgba {
  const out = blank(img.w * 2, img.h * 2);
  for (let y = 0; y < out.h; y++) {
    const sy = y < img.h ? y : 2 * img.h - 1 - y;
    for (let x = 0; x < out.w; x++) {
      const sx = x < img.w ? x : 2 * img.w - 1 - x;
      const s = (sy * img.w + sx) * 4, d = (y * out.w + x) * 4;
      out.data[d] = img.data[s]; out.data[d + 1] = img.data[s + 1]; out.data[d + 2] = img.data[s + 2]; out.data[d + 3] = img.data[s + 3];
    }
  }
  return out;
}
