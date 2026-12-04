/**
 * PHOTO STUDIO composition (STAGE 4.5): puts the room picture (rendered with a transparent
 * background, already the photo box's aspect) into the chosen style on a plain 2D canvas.
 * Text only appears when the player turned it on; no watermark, slogan or filler words.
 */
import { styleLayout, type Box, type PhotoStyle } from './photoLayout';

type Img = CanvasImageSource & { width: number; height: number };
type Ctx = CanvasRenderingContext2D;

export interface ComposeText {
  title?: string;
  /** Short facts: room name, date, series (each one item). */
  meta: string[];
  note?: string;
}

export interface ComposeInput {
  room: Img;
  style: PhotoStyle;
  /** Colour behind the room (null: transparent). */
  background: string | null;
  text: ComposeText;
  /** Catalog style: furniture of the room (picture + name). */
  strip?: Array<{ image?: Img; name: string }>;
  font: string;
  /** Where the room itself sits in its picture (0..1 of the picture), when known: the miniature shadow goes under it. */
  content?: Box;
}

const PAPER = '#fffaf3';
const INK = '#4a3b45';
const INK_SOFT = '#8a7681';

export function hasText(t: ComposeText) {
  return !!(t.title || t.meta.length || t.note);
}

function luminance(color: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(color);
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** Mixes a #rrggbb colour with white (t > 0) or black (t < 0). */
export function shade(color: string, t: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec(color);
  if (!m) return color;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(t >= 0 ? v + (255 - v) * t : v * (1 + t)));
  return `#${ch.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function rounded(ctx: Ctx, b: Box, r: number) {
  ctx.beginPath();
  if (r > 0) ctx.roundRect(b.x, b.y, b.w, b.h, r);
  else ctx.rect(b.x, b.y, b.w, b.h);
}

function contain(ctx: Ctx, img: Img, b: Box) {
  const k = Math.min(b.w / img.width, b.h / img.height);
  const w = img.width * k, h = img.height * k;
  ctx.drawImage(img, b.x + (b.w - w) / 2, b.y + (b.h - h) / 2, w, h);
}

function ellipsis(ctx: Ctx, text: string, maxW: number) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}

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
  if (out.length === lines && out.join('').length < [...text].length) out[lines - 1] = ellipsis(ctx, `${out[lines - 1]}…`, maxW);
  return out;
}

/** Title, facts and note stacked in a box; sizes follow the box so any resolution looks alike. */
function drawText(ctx: Ctx, t: ComposeText, b: Box, o: { font: string; ink: string; soft: string; align: CanvasTextAlign; vertical?: 'center' | 'top' }) {
  const unit = Math.min(b.h, b.w * 0.25);
  const titleSize = Math.max(10, unit * (t.meta.length || t.note ? 0.34 : 0.42));
  const metaSize = Math.max(8, titleSize * 0.5);
  const noteSize = Math.max(8, titleSize * 0.52);
  const rows: Array<{ text: string; size: number; weight: number; color: string }> = [];
  if (t.title) rows.push({ text: t.title, size: titleSize, weight: 900, color: o.ink });
  if (t.meta.length) rows.push({ text: t.meta.join('　·　'), size: metaSize, weight: 800, color: o.soft });
  const lines: typeof rows = [];
  for (const r of rows) {
    ctx.font = `${r.weight} ${r.size}px ${o.font}`;
    lines.push({ ...r, text: ellipsis(ctx, r.text, b.w) });
  }
  if (t.note) {
    ctx.font = `700 ${noteSize}px ${o.font}`;
    const room = b.h - lines.reduce((s, l) => s + l.size * 1.3, 0);
    const n = Math.max(1, Math.min(4, Math.floor(room / (noteSize * 1.4))));
    for (const w of wrap(ctx, t.note, b.w, n)) lines.push({ text: w, size: noteSize, weight: 700, color: o.ink });
  }
  const total = lines.reduce((s, l) => s + l.size * 1.32, 0);
  let y = o.vertical === 'top' ? b.y : b.y + Math.max(0, (b.h - total) / 2);
  const x = o.align === 'center' ? b.x + b.w / 2 : o.align === 'right' ? b.x + b.w : b.x;
  ctx.textAlign = o.align;
  ctx.textBaseline = 'top';
  for (const l of lines) {
    if (y + l.size > b.y + b.h + 1) break;
    ctx.font = `${l.weight} ${l.size}px ${o.font}`;
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, x, y);
    y += l.size * 1.32;
  }
}

function inks(page: string | null) {
  const dark = page ? luminance(page) < 0.3 : false;
  return dark ? { ink: '#fff7f2', soft: 'rgba(255,247,242,0.72)' } : { ink: INK, soft: INK_SOFT };
}

/** Draws the finished picture onto `canvas` (its size is the output size). */
export function composePhoto(canvas: HTMLCanvasElement, input: ComposeInput) {
  const W = canvas.width, H = canvas.height;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, W, H);
  const text = input.style === 'transparent' ? { meta: [] } : input.text;
  const strip = input.style === 'catalog' && input.strip?.length ? input.strip : undefined;
  const L = styleLayout(input.style, W, H, { hasText: hasText(text), hasStrip: !!strip });
  const u = Math.min(W, H);
  const bg = input.style === 'transparent' ? null : input.background;
  const font = input.font;

  switch (input.style) {
    case 'plain':
    case 'transparent': {
      if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H); }
      contain(ctx, input.room, L.photo);
      if (L.text) drawText(ctx, text, L.text, { font, ...inks(bg), align: 'left' });
      break;
    }
    case 'miniature': {
      if (bg) {
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, shade(bg, 0.35));
        g.addColorStop(0.62, bg);
        g.addColorStop(1, shade(bg, -0.08));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
      // soft contact shadow of the model on the table
      const p = L.photo;
      const c = input.content
        ? { x: p.x + input.content.x * p.w, y: p.y + input.content.y * p.h, w: input.content.w * p.w, h: input.content.h * p.h }
        : p;
      const sx = c.x + c.w / 2, sy = Math.min(p.y + p.h, c.y + c.h * 0.95);
      const rx = Math.min(p.w, c.w) * 0.42, ry = Math.max(4, Math.min(p.h, c.h) * 0.07);
      const sh = ctx.createRadialGradient(sx, sy, 0, sx, sy, rx);
      sh.addColorStop(0, 'rgba(70,40,50,0.26)');
      sh.addColorStop(0.6, 'rgba(70,40,50,0.1)');
      sh.addColorStop(1, 'rgba(70,40,50,0)');
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(1, ry / rx);
      ctx.translate(-sx, -sy);
      ctx.fillStyle = sh;
      ctx.beginPath();
      ctx.arc(sx, sy, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      contain(ctx, input.room, p);
      if (bg) {
        // gentle vignette: reads as a tabletop photo, not a screenshot
        const v = ctx.createRadialGradient(W / 2, H / 2, u * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.62);
        v.addColorStop(0, 'rgba(60,30,40,0)');
        v.addColorStop(1, 'rgba(60,30,40,0.14)');
        ctx.fillStyle = v;
        ctx.fillRect(0, 0, W, H);
      }
      if (L.text) drawText(ctx, text, L.text, { font, ...inks(bg), align: 'center' });
      break;
    }
    case 'postcard': {
      ctx.fillStyle = PAPER;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      rounded(ctx, L.photo, L.radius);
      ctx.clip();
      ctx.fillStyle = bg ?? shade(PAPER, -0.03);
      ctx.fillRect(L.photo.x, L.photo.y, L.photo.w, L.photo.h);
      contain(ctx, input.room, L.photo);
      ctx.restore();
      if (L.text) {
        const portrait = L.text.w > L.text.h * 2;
        if (!portrait) {
          // a hairline divides picture and message, like the back of a postcard
          ctx.strokeStyle = 'rgba(74,59,69,0.18)';
          ctx.lineWidth = Math.max(1, u * 0.002);
          ctx.beginPath();
          const x = L.text.x - (L.text.x - (L.photo.x + L.photo.w)) / 2;
          ctx.moveTo(x, L.text.y + L.text.h * 0.08);
          ctx.lineTo(x, L.text.y + L.text.h * 0.92);
          ctx.stroke();
        }
        drawText(ctx, text, portrait ? L.text : { ...L.text, h: Math.min(L.text.h, L.text.w * 1.1) }, { font, ink: INK, soft: INK_SOFT, align: 'left', vertical: portrait ? 'center' : 'top' });
      }
      break;
    }
    case 'card': {
      if (bg) { ctx.fillStyle = shade(bg, -0.06); ctx.fillRect(0, 0, W, H); }
      const c = L.card!;
      ctx.save();
      ctx.shadowColor = 'rgba(70,40,50,0.22)';
      ctx.shadowBlur = u * 0.04;
      ctx.shadowOffsetY = u * 0.012;
      ctx.fillStyle = '#fffdfa';
      rounded(ctx, c, u * 0.04);
      ctx.fill();
      ctx.restore();
      ctx.save();
      rounded(ctx, L.photo, L.radius);
      ctx.clip();
      ctx.fillStyle = bg ? shade(bg, 0.25) : '#f6efe9';
      ctx.fillRect(L.photo.x, L.photo.y, L.photo.w, L.photo.h);
      contain(ctx, input.room, L.photo);
      ctx.restore();
      if (L.text && hasText(text)) drawText(ctx, text, L.text, { font, ink: INK, soft: INK_SOFT, align: 'left' });
      break;
    }
    case 'catalog': {
      const page = bg ?? PAPER;
      ctx.fillStyle = page;
      ctx.fillRect(0, 0, W, H);
      const ink = inks(page);
      if (L.text) drawText(ctx, text, L.text, { font, ...ink, align: 'left' });
      ctx.save();
      rounded(ctx, L.photo, L.radius);
      ctx.clip();
      ctx.fillStyle = shade(page, luminance(page) < 0.3 ? 0.08 : 0.4);
      ctx.fillRect(L.photo.x, L.photo.y, L.photo.w, L.photo.h);
      contain(ctx, input.room, L.photo);
      ctx.restore();
      if (L.strip && strip) drawStrip(ctx, strip, L.strip, font, ink);
      break;
    }
  }
}

/** Furniture tiles in one row (as many as fit), names under them. */
function drawStrip(ctx: Ctx, items: NonNullable<ComposeInput['strip']>, b: Box, font: string, ink: { ink: string; soft: string }) {
  const nameH = b.h * 0.2;
  const tile = b.h - nameH;
  const gap = tile * 0.14;
  const n = Math.max(1, Math.min(items.length, Math.floor((b.w + gap) / (tile + gap))));
  const w = n * tile + (n - 1) * gap;
  let x = b.x + (b.w - w) / 2;
  const size = Math.max(8, nameH * 0.52);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const it of items.slice(0, n)) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    rounded(ctx, { x, y: b.y, w: tile, h: tile }, tile * 0.14);
    ctx.fill();
    if (it.image) contain(ctx, it.image, { x: x + tile * 0.1, y: b.y + tile * 0.1, w: tile * 0.8, h: tile * 0.8 });
    ctx.font = `800 ${size}px ${font}`;
    ctx.fillStyle = ink.ink;
    ctx.fillText(ellipsis(ctx, it.name, tile + gap * 0.8), x + tile / 2, b.y + tile + nameH * 0.2);
    x += tile + gap;
  }
}
