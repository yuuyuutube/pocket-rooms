/**
 * Series catalog poster (STAGE 4.2): series name and cover on top, the demo room in the
 * middle, the furniture below, like a new-furniture announcement. Pure canvas drawing from
 * already loaded images, so the same code renders the preview and the high resolution PNG.
 */
import type { CollectionDef, FurnitureDefinition } from '../model/types';

export type PosterRatio = '1:1' | '4:5' | '9:16' | '16:9';
export type PosterDensity = 'large' | 'medium' | 'small';

export const POSTER_SIZE: Record<PosterRatio, [number, number]> = {
  '1:1': [1080, 1080], '4:5': [1080, 1350], '9:16': [1080, 1920], '16:9': [1920, 1080],
};
const BASE_COLS: Record<PosterDensity, number> = { large: 3, medium: 5, small: 7 };

export interface PosterOptions {
  ratio: PosterRatio;
  density: PosterDensity;
  names: boolean;
  variants: boolean;
  background: string;
  /** Output pixels per poster unit (1 = 1080 px wide portrait). */
  scale: number;
  font: string;
}

export interface PosterItem { def: FurnitureDefinition; image?: CanvasImageSource & { width: number; height: number } }
export interface PosterInput {
  series: CollectionDef;
  items: PosterItem[];
  /** Demo room (or cover) shown large in the middle. */
  hero?: CanvasImageSource & { width: number; height: number };
  footer: string;
}

type Ctx = CanvasRenderingContext2D;
interface Box { x: number; y: number; w: number; h: number }

function luminance(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

function rounded(ctx: Ctx, b: Box, r: number) {
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, r);
}

function font(o: PosterOptions, size: number, weight = 800) {
  return `${weight} ${size}px ${o.font}`;
}

/** Largest font size (<= size) that fits the width. */
function fit(ctx: Ctx, text: string, maxW: number, size: number, o: PosterOptions, weight = 800, min = 12) {
  let s = size;
  ctx.font = font(o, s, weight);
  while (s > min && ctx.measureText(text).width > maxW) { s -= 2; ctx.font = font(o, s, weight); }
  return s;
}

function ellipsis(ctx: Ctx, text: string, maxW: number) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}

/** Wraps text by character (CJK friendly) into at most `lines` lines. */
function wrap(ctx: Ctx, text: string, maxW: number, lines: number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const ch of text) {
    if (ctx.measureText(cur + ch).width > maxW && cur) {
      out.push(cur);
      cur = ch.trimStart();
      if (out.length === lines) break;
    } else cur += ch;
  }
  if (out.length < lines && cur) out.push(cur);
  if (out.length === lines && out.join('').length < text.length) out[lines - 1] = ellipsis(ctx, `${out[lines - 1]}…`, maxW);
  return out;
}

function drawContain(ctx: Ctx, img: CanvasImageSource & { width: number; height: number }, b: Box) {
  const k = Math.min(b.w / img.width, b.h / img.height);
  const w = img.width * k, h = img.height * k;
  ctx.drawImage(img, b.x + (b.w - w) / 2, b.y + (b.h - h) / 2, w, h);
}

function drawCover(ctx: Ctx, img: CanvasImageSource & { width: number; height: number }, b: Box) {
  const k = Math.max(b.w / img.width, b.h / img.height);
  const w = img.width * k, h = img.height * k;
  ctx.drawImage(img, b.x + (b.w - w) / 2, b.y + (b.h - h) / 2, w, h);
}

function header(ctx: Ctx, input: PosterInput, o: PosterOptions, b: Box, ink: string, soft: string): number {
  const c = input.series;
  let y = b.y;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  // count pill (right)
  ctx.font = font(o, 22, 800);
  const pill = `${input.items.length} ITEMS`;
  const pw = ctx.measureText(pill).width + 36;
  rounded(ctx, { x: b.x + b.w - pw, y, w: pw, h: 42 }, 21);
  ctx.fillStyle = c.color;
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillText(pill, b.x + b.w - pw + 18, y + 10);
  // kicker
  const kicker = (c.subtitle ?? 'FURNITURE COLLECTION').toUpperCase();
  ctx.fillStyle = c.color;
  ctx.font = font(o, 24, 800);
  if ('letterSpacing' in ctx) (ctx as Ctx & { letterSpacing: string }).letterSpacing = '4px';
  ctx.fillText(ellipsis(ctx, kicker, b.w - pw - 24), b.x, y + 8);
  if ('letterSpacing' in ctx) (ctx as Ctx & { letterSpacing: string }).letterSpacing = '0px';
  y += 58;
  // name
  const size = fit(ctx, c.name, b.w, 72, o, 900, 32);
  ctx.fillStyle = ink;
  ctx.fillText(c.name, b.x, y);
  y += size * 1.2;
  // description
  if (c.description) {
    ctx.font = font(o, 25, 600);
    ctx.fillStyle = soft;
    for (const line of wrap(ctx, c.description, b.w, 2)) { ctx.fillText(line, b.x, y); y += 36; }
  }
  return y - b.y;
}

function hero(ctx: Ctx, img: PosterInput['hero'], b: Box, color: string) {
  if (!img) return;
  ctx.save();
  ctx.shadowColor = 'rgba(70, 45, 60, 0.18)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 10;
  rounded(ctx, b, 32);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.restore();
  ctx.save();
  rounded(ctx, { x: b.x + 10, y: b.y + 10, w: b.w - 20, h: b.h - 20 }, 24);
  ctx.clip();
  ctx.fillStyle = `${color}22`;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  drawCover(ctx, img, { x: b.x + 10, y: b.y + 10, w: b.w - 20, h: b.h - 20 });
  ctx.restore();
}

function grid(ctx: Ctx, input: PosterInput, o: PosterOptions, b: Box, ink: string) {
  const n = input.items.length;
  if (!n) return;
  const labelH = o.names ? 34 : 0;
  const dotsH = o.variants ? 22 : 0;
  const gap = 16;
  const wide = b.w / b.h > 1.6;
  const want = BASE_COLS[o.density] + (wide ? 1 : 0);
  const preferred = (b.w - gap * (want - 1)) / want;
  // the density sets the preferred tile size; more columns only when that would not fit
  const sizeAt = (c: number) => {
    const rows = Math.ceil(n / c);
    return Math.min((b.w - gap * (c - 1)) / c, (b.h - gap * (rows - 1)) / rows - labelH - dotsH);
  };
  let cols = Math.min(n, want);
  let cell = sizeAt(cols);
  for (let c = cols + 1; c <= n && cell < preferred; c++) {
    const v = sizeAt(c);
    if (v > cell) { cell = v; cols = c; }
  }
  cell = Math.max(8, Math.min(cell, preferred));
  const rows = Math.ceil(n / cols);
  const cellH = cell + labelH + dotsH;
  const totalH = rows * cellH + (rows - 1) * gap;
  const y0 = b.y + Math.max(0, (b.h - totalH) / 2);
  input.items.forEach((it, i) => {
    const r = Math.floor(i / cols);
    const inRow = Math.min(cols, n - r * cols);
    const rowW = inRow * cell + (inRow - 1) * gap;
    const x = b.x + (b.w - rowW) / 2 + (i % cols) * (cell + gap);
    const y = y0 + r * (cellH + gap);
    ctx.save();
    ctx.shadowColor = 'rgba(70, 45, 60, 0.10)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    rounded(ctx, { x, y, w: cell, h: cellH }, Math.min(24, cell * 0.16));
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.restore();
    if (it.image) drawContain(ctx, it.image, { x: x + cell * 0.1, y: y + cell * 0.08, w: cell * 0.8, h: cell * 0.84 });
    let ty = y + cell;
    if (o.variants && it.def.variants.length > 1) {
      const vs = it.def.variants.slice(0, 6);
      const d = Math.min(14, cell / 10);
      const step = d + 6;
      let vx = x + cell / 2 - ((vs.length - 1) * step) / 2;
      for (const v of vs) {
        ctx.beginPath();
        ctx.arc(vx, ty + dotsH / 2 - 2, d / 2, 0, Math.PI * 2);
        ctx.fillStyle = v.swatch.slice(0, 7);
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(70,45,60,0.18)';
        ctx.stroke();
        vx += step;
      }
    }
    ty += dotsH;
    if (o.names) {
      const size = Math.max(13, Math.min(20, cell / 7));
      ctx.font = font(o, size, 800);
      ctx.fillStyle = ink === '#fff' ? '#4a3640' : ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ellipsis(ctx, it.def.name, cell - 16), x + cell / 2, ty + labelH / 2 - 6);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
    }
  });
}

/** Draws the poster onto a canvas sized for `o.scale`. */
export function drawPoster(canvas: HTMLCanvasElement, input: PosterInput, o: PosterOptions) {
  const [W, H] = POSTER_SIZE[o.ratio];
  canvas.width = Math.round(W * o.scale);
  canvas.height = Math.round(H * o.scale);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(o.scale, 0, 0, o.scale, 0, 0);
  ctx.imageSmoothingQuality = 'high';
  const dark = luminance(o.background) < 0.25;
  const ink = dark ? '#fff' : '#4a3640';
  const soft = dark ? 'rgba(255,255,255,0.72)' : 'rgba(74,54,64,0.72)';
  const color = input.series.color;

  // background: paper colour, a soft series-colour glow and a light dot pattern
  ctx.fillStyle = o.background;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.85, 0, 0, W * 0.85, 0, Math.max(W, H) * 0.8);
  glow.addColorStop(0, `${color}33`);
  glow.addColorStop(1, `${color}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = dark ? 'rgba(255,255,255,0.05)' : `${color}14`;
  for (let y = 18; y < H; y += 36) for (let x = (y / 36) % 2 ? 36 : 18; x < W; x += 36) { ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2); ctx.fill(); }

  const pad = Math.round(Math.min(W, H) * 0.06);
  const footerH = 40;
  // footer
  ctx.font = font(o, 20, 800);
  ctx.fillStyle = soft;
  ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) (ctx as Ctx & { letterSpacing: string }).letterSpacing = '3px';
  ctx.fillText('POCKET ROOMS', pad, H - pad / 2 - footerH / 4);
  ctx.textAlign = 'right';
  ctx.fillText(input.footer, W - pad, H - pad / 2 - footerH / 4);
  if ('letterSpacing' in ctx) (ctx as Ctx & { letterSpacing: string }).letterSpacing = '0px';
  ctx.textAlign = 'left';

  const inner: Box = { x: pad, y: pad, w: W - pad * 2, h: H - pad * 2 - footerH / 2 };
  if (W > H) {
    // landscape: title + demo room on the left, furniture on the right
    const leftW = inner.w * 0.42;
    const hh = header(ctx, input, o, { x: inner.x, y: inner.y, w: leftW, h: inner.h }, ink, soft);
    if (input.hero) hero(ctx, input.hero, { x: inner.x, y: inner.y + hh + 24, w: leftW, h: inner.h - hh - 24 }, color);
    grid(ctx, input, o, { x: inner.x + leftW + pad * 0.8, y: inner.y, w: inner.w - leftW - pad * 0.8, h: inner.h }, ink);
    return;
  }
  const hh = header(ctx, input, o, inner, ink, soft);
  let y = inner.y + hh + 28;
  if (input.hero) {
    const heroH = Math.min((inner.h - hh) * (o.ratio === '9:16' ? 0.4 : 0.44), inner.w * 0.66);
    hero(ctx, input.hero, { x: inner.x, y, w: inner.w, h: heroH }, color);
    y += heroH + 32;
  }
  grid(ctx, input, o, { x: inner.x, y, w: inner.w, h: inner.y + inner.h - y }, ink);
}
