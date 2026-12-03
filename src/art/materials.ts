/**
 * Floor and wallpaper materials. Each material paints a flat, top-down square
 * (floor: one tile; wallpaper: one tile-wide strip of the full wall height).
 * The backdrop renderer projects these flat images onto the isometric planes,
 * so patterns tile seamlessly and new materials never touch the engine.
 */
import type { MaterialDef } from '../model/types';
import { lighten, mix, rgba, shade } from './color';

type Ctx = CanvasRenderingContext2D;

export interface FloorMaterial extends MaterialDef {
  kind: 'floor';
  /** Paint one tile into [0,s]x[0,s]; (tx, ty) allow per-tile variation. */
  paint(ctx: Ctx, s: number, tx: number, ty: number): void;
}

export interface WallMaterial extends MaterialDef {
  kind: 'wallpaper';
  /** Paint one wall segment [0,w]x[0,h] (h = wall height, top at 0). `seg` = segment index. */
  paint(ctx: Ctx, w: number, h: number, seg: number): void;
}

function hash(a: number, b: number, c = 0): number {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function planks(base: string, seam: string): FloorMaterial['paint'] {
  return (ctx, s, tx, ty) => {
    const rows = 4;
    const ph = s / rows;
    for (let r = 0; r < rows; r++) {
      const gy = ty * rows + r;
      const offset = (hash(gy, 7) * 2) | 0;
      const startTile = tx - ((tx + offset) % 2);
      for (let part = 0; part < 2; part++) {
        const t0 = startTile + part * 2;
        const x0 = (t0 - tx) * s;
        const v = hash(gy, t0, 3);
        ctx.fillStyle = v < 0.33 ? base : v < 0.66 ? lighten(base, 0.07) : shade(base, 0.06);
        ctx.fillRect(x0, r * ph, s * 2, ph);
        ctx.fillStyle = rgba(seam, 0.22);
        ctx.fillRect(x0 - s / 128, r * ph, s / 64, ph);
      }
      ctx.fillStyle = rgba(seam, 0.22);
      ctx.fillRect(0, r * ph, s, s / 96);
      ctx.fillStyle = rgba('#ffffff', 0.12);
      ctx.fillRect(0, r * ph + s / 96, s, s / 96);
    }
  };
}

export const FLOORS: FloorMaterial[] = [
  { id: 'wood-light', kind: 'floor', name: '淺色木地板', swatch: '#e9c08e', paint: planks('#ebc391', '#a8774e') },
  { id: 'wood-dark', kind: 'floor', name: '深色木地板', swatch: '#a8714a', paint: planks('#a9734c', '#5e3a26') },
  {
    id: 'tile-white', kind: 'floor', name: '白色磁磚', swatch: '#f2f0ea',
    paint: (ctx, s) => {
      ctx.fillStyle = '#d9d6cf';
      ctx.fillRect(0, 0, s, s);
      const g = s / 48;
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const x = (i * s) / 2 + g, y = (j * s) / 2 + g, w = s / 2 - g * 2;
        ctx.fillStyle = '#f6f4ef';
        ctx.fillRect(x, y, w, w);
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.fillRect(x, y, w, g * 1.2);
        ctx.fillRect(x, y, g * 1.2, w);
      }
    },
  },
  {
    id: 'checker', kind: 'floor', name: '黑白棋盤格', swatch: '#4a4458',
    paint: (ctx, s, tx, ty) => {
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const dark = (tx * 2 + i + ty * 2 + j) % 2 === 1;
        ctx.fillStyle = dark ? '#4c465c' : '#f5f1e8';
        ctx.fillRect((i * s) / 2, (j * s) / 2, s / 2, s / 2);
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.12)';
      ctx.lineWidth = s / 80;
      ctx.strokeRect(0, 0, s, s);
    },
  },
  {
    id: 'tatami', kind: 'floor', name: '榻榻米', swatch: '#c9cf8a',
    paint: (ctx, s, tx, ty) => {
      const vertical = (tx + ty) % 2 === 0;
      ctx.fillStyle = '#cdd291';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = 'rgba(120,130,60,0.35)';
      ctx.lineWidth = s / 128;
      for (let k = 1; k < 18; k++) {
        const p = (k * s) / 18;
        ctx.beginPath();
        if (vertical) { ctx.moveTo(p, 0); ctx.lineTo(p, s); } else { ctx.moveTo(0, p); ctx.lineTo(s, p); }
        ctx.stroke();
      }
      ctx.fillStyle = '#4f6a3e';
      const b = s / 12;
      if (vertical) { ctx.fillRect(0, 0, b, s); ctx.fillRect(s - b, 0, b, s); } else { ctx.fillRect(0, 0, s, b); ctx.fillRect(0, s - b, s, b); }
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      if (vertical) ctx.fillRect(b * 0.3, 0, b * 0.2, s); else ctx.fillRect(0, b * 0.3, s, b * 0.2);
    },
  },
  {
    id: 'carpet', kind: 'floor', name: '米色地毯', swatch: '#e8d6bb',
    paint: (ctx, s, tx, ty) => {
      ctx.fillStyle = '#e9d8be';
      ctx.fillRect(0, 0, s, s);
      for (let k = 0; k < 140; k++) {
        const x = hash(tx, ty, k) * s;
        const y = hash(ty, tx, k + 99) * s;
        ctx.fillStyle = k % 2 ? 'rgba(255,255,255,0.35)' : 'rgba(150,110,70,0.14)';
        ctx.fillRect(x, y, s / 64, s / 64);
      }
    },
  },
  {
    id: 'grass', kind: 'floor', name: '草地', swatch: '#8fcd6f',
    paint: (ctx, s, tx, ty) => {
      ctx.fillStyle = '#93cf72';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#6fb257';
      ctx.lineWidth = s / 70;
      ctx.lineCap = 'round';
      for (let k = 0; k < 26; k++) {
        const x = hash(tx, ty, k) * s;
        const y = hash(ty + 3, tx, k) * s;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + s * 0.03, y - s * 0.05);
        ctx.stroke();
      }
      if (hash(tx, ty, 5) > 0.6) {
        const x = hash(tx, ty, 6) * s * 0.8 + s * 0.1;
        const y = hash(tx, ty, 7) * s * 0.8 + s * 0.1;
        ctx.fillStyle = hash(tx, ty, 8) > 0.5 ? '#fff6d8' : '#ffb8c8';
        for (let p = 0; p < 5; p++) {
          const a = (p / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(x + Math.cos(a) * s * 0.025, y + Math.sin(a) * s * 0.025, s * 0.022, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#ffd25a';
        ctx.beginPath();
        ctx.arc(x, y, s * 0.018, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  },
  {
    id: 'stone', kind: 'floor', name: '石磚', swatch: '#c9bfb2',
    paint: (ctx, s, tx, ty) => {
      ctx.fillStyle = '#a99e92';
      ctx.fillRect(0, 0, s, s);
      const cells = [[0, 0, 0.55, 0.5], [0.55, 0, 0.45, 0.5], [0, 0.5, 0.4, 0.5], [0.4, 0.5, 0.6, 0.5]];
      cells.forEach(([x, y, w, h], i) => {
        const g = s * 0.035;
        const v = hash(tx, ty, i);
        ctx.fillStyle = mix('#d6cdc0', '#bfb4a6', v);
        roundRectPath(ctx, x * s + g, y * s + g, w * s - g * 2, h * s - g * 2, s * 0.06);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        roundRectPath(ctx, x * s + g * 1.6, y * s + g * 1.6, w * s - g * 3.2, (h * s - g * 2) * 0.3, s * 0.04);
        ctx.fill();
      });
    },
  },
];

function roundRectPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function stripes(base: string, stripe: string): WallMaterial['paint'] {
  return (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = stripe;
    for (let k = 0; k < 4; k++) ctx.fillRect((k * w) / 4 + w * 0.06, 0, w * 0.08, h);
    ctx.fillStyle = rgba(stripe, 0.5);
    for (let k = 0; k < 4; k++) ctx.fillRect((k * w) / 4 + w * 0.17, 0, w * 0.02, h);
  };
}

export const WALLPAPERS: WallMaterial[] = [
  { id: 'cream-stripe', kind: 'wallpaper', name: '奶油條紋', swatch: '#fbe9cf', paint: stripes('#fcefd9', '#f6dcb8') },
  { id: 'mint-stripe', kind: 'wallpaper', name: '薄荷條紋', swatch: '#cfeee0', paint: stripes('#e3f5ec', '#c5e9d8') },
  {
    id: 'pink-dot', kind: 'wallpaper', name: '粉紅點點', swatch: '#fbd6dc',
    paint: (ctx, w, h) => {
      ctx.fillStyle = '#fde3e6';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffffff';
      const step = w / 3;
      for (let y = step / 2, row = 0; y < h + step; y += step * 0.85, row++) {
        for (let x = (row % 2 ? step / 2 : 0); x <= w + 1; x += step) {
          ctx.beginPath();
          ctx.arc(x, y, w * 0.035, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
  },
  {
    id: 'sky-gingham', kind: 'wallpaper', name: '藍色格紋', swatch: '#cfe2f3',
    paint: (ctx, w, h) => {
      ctx.fillStyle = '#f3f8fc';
      ctx.fillRect(0, 0, w, h);
      const step = w / 4;
      ctx.fillStyle = 'rgba(140,185,225,0.35)';
      for (let x = 0; x < w; x += step) ctx.fillRect(x, 0, step / 2, h);
      for (let y = 0; y < h; y += step) ctx.fillRect(0, y, w, step / 2);
    },
  },
  {
    id: 'wood-panel', kind: 'wallpaper', name: '木質牆板', swatch: '#d9a774',
    paint: (ctx, w, h) => {
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = k % 2 ? '#d8a673' : '#dcac7a';
        ctx.fillRect((k * w) / 3, 0, w / 3, h);
        ctx.fillStyle = 'rgba(110,70,40,0.4)';
        ctx.fillRect((k * w) / 3, 0, w / 120, h);
        ctx.fillStyle = 'rgba(255,255,255,0.15)';
        ctx.fillRect((k * w) / 3 + w / 120, 0, w / 120, h);
      }
    },
  },
  {
    id: 'flower', kind: 'wallpaper', name: '小花壁紙', swatch: '#fff1c9',
    paint: (ctx, w, h, seg) => {
      ctx.fillStyle = '#fff4d6';
      ctx.fillRect(0, 0, w, h);
      const step = w / 2;
      let row = 0;
      for (let y = step / 2; y < h + step; y += step * 0.9, row++) {
        for (let x = row % 2 ? step / 2 : 0; x <= w + 1; x += step) {
          const col = (Math.round(x / step) + row + seg * 2) % 3 === 0 ? '#f5a8b8' : (Math.round(x / step) + row) % 3 === 1 ? '#9fcdee' : '#f3c35a';
          ctx.fillStyle = col;
          for (let p = 0; p < 5; p++) {
            const a = (p / 5) * Math.PI * 2;
            ctx.beginPath();
            ctx.arc(x + Math.cos(a) * w * 0.035, y + Math.sin(a) * w * 0.035, w * 0.03, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(x, y, w * 0.022, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
  },
  {
    id: 'brick', kind: 'wallpaper', name: '紅磚', swatch: '#d08a6c',
    paint: (ctx, w, h) => {
      ctx.fillStyle = '#e8d4c4';
      ctx.fillRect(0, 0, w, h);
      const bh = w / 6;
      const bw = w / 2;
      let row = 0;
      for (let y = 0; y < h; y += bh, row++) {
        for (let x = row % 2 ? -bw / 2 : 0; x < w; x += bw) {
          ctx.fillStyle = mix('#cf8a6b', '#c07658', hash(Math.round(x), row, 4));
          roundRectPath(ctx, x + w * 0.01, y + w * 0.01, bw - w * 0.02, bh - w * 0.02, w * 0.012);
          ctx.fill();
        }
      }
    },
  },
  {
    id: 'navy-star', kind: 'wallpaper', name: '星空', swatch: '#5d6aa3',
    paint: (ctx, w, h, seg) => {
      ctx.fillStyle = '#5c6aa4';
      ctx.fillRect(0, 0, w, h);
      for (let k = 0; k < 9; k++) {
        const x = hash(seg, k, 1) * w;
        const y = hash(k, seg, 2) * h;
        const r = w * (0.015 + hash(seg, k, 3) * 0.025);
        ctx.fillStyle = k % 3 ? 'rgba(255,248,214,0.9)' : 'rgba(255,255,255,0.6)';
        star(ctx, x, y, r);
      }
    },
  },
];

function star(ctx: Ctx, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

const floorMap = new Map(FLOORS.map((m) => [m.id, m]));
const wallMap = new Map(WALLPAPERS.map((m) => [m.id, m]));
/** User made materials (FURNITURE LAB), registered once their image is decoded. */
const customFloors = new Map<string, FloorMaterial & { archived?: boolean }>();
const customWalls = new Map<string, WallMaterial & { archived?: boolean }>();
let version = 0;

export const floorMaterial = (id: string) => floorMap.get(id) ?? customFloors.get(id) ?? FLOORS[0];
export const wallMaterial = (id: string) => wallMap.get(id) ?? customWalls.get(id) ?? WALLPAPERS[0];

/** Changes whenever custom materials change (part of the backdrop cache key). */
export const materialsVersion = () => version;

export function registerMaterial(m: (FloorMaterial | WallMaterial) & { archived?: boolean }) {
  if (m.kind === 'floor') customFloors.set(m.id, m);
  else customWalls.set(m.id, m);
  version++;
}

export function unregisterMaterial(id: string) {
  if (customFloors.delete(id) || customWalls.delete(id)) version++;
}

export const isCustomMaterial = (id: string) => customFloors.has(id) || customWalls.has(id);

/** Inventory lists: built-ins first, then user materials (archived ones stay usable in rooms but hidden). */
export const floorList = (): FloorMaterial[] => [...FLOORS, ...[...customFloors.values()].filter((m) => !m.archived)];
export const wallList = (): WallMaterial[] => [...WALLPAPERS, ...[...customWalls.values()].filter((m) => !m.archived)];

/** Small preview swatch for UI buttons (flat, not projected). */
export function materialPreview(m: FloorMaterial | WallMaterial, size = 96): string {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  if (m.kind === 'floor') {
    const half = size / 2;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      ctx.save();
      ctx.translate(i * half, j * half);
      m.paint(ctx, half, i, j);
      ctx.restore();
    }
  } else {
    ctx.save();
    ctx.scale(1, 1);
    m.paint(ctx, size, size * 1.6, 0);
    ctx.restore();
  }
  return c.toDataURL();
}
