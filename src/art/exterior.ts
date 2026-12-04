/**
 * Room exteriors, shared by the room view, photos and thumbnails.
 *
 * Sky, aurora and far hills are flat paint. Everything with volume (pines, shrubs, cottages,
 * lamps) is an iso3d model from `scenery.ts`, so it shares the room's projection and lighting.
 * Scenery is laid out around the room with a seeded random walk: farther objects (higher on
 * screen) are smaller and hazier, nothing hides behind the walls, nothing overlaps the floor.
 */
import { exteriorById } from '../content/exteriors';
import { ENGINE, HALF_H, HALF_W } from '../engine/config';
import type { RoomData } from '../model/types';
import { mix } from './color';
import { sceneryArt, type SceneryArt, type SceneryKind, type SceneryPalette } from './scenery';
import { paintArt } from './svgPaint';
import { isSeasonalExterior, seasonalMotion, renderSeasonalExterior, type ExteriorMotionShape } from './exteriors/seasonal';

type RoomShape = Pick<RoomData, 'size' | 'wallData' | 'environmentSettings'>;

/**
 * Cloud forms as ellipses [dx, dy, rx, ry] around a flat baseline at y = 0: a wide base
 * for the flat bottom and round puffs sitting on it, bigger toward the middle.
 */
const CLOUDS: Array<Array<[number, number, number, number]>> = [
  [[0, -2, 70, 11], [-42, -9, 20, 16], [-16, -20, 27, 25], [16, -17, 24, 22], [42, -8, 18, 14]],
  [[0, -2, 62, 10], [-34, -10, 22, 18], [0, -19, 25, 24], [32, -9, 19, 15]],
  [[0, -2, 54, 9], [-24, -10, 19, 16], [8, -15, 22, 20], [34, -6, 13, 10]],
];
export function exteriorBounds(room: RoomShape) {
  return {
    left: -room.size.d * 48 - 170, right: room.size.w * 48 + 170,
    top: -room.wallData.height * 48 - 150, bottom: (room.size.w + room.size.d) * 24 + 100,
  };
}

export function exteriorSky(room: RoomShape, timeMs = 0): ExteriorMotionShape[] {
  const def = exteriorById(room.environmentSettings.exterior);
  if (!def) return [];
  const b = exteriorBounds(room), width = b.right - b.left;
  if (isSeasonalExterior(def.id)) return seasonalMotion(room, b, timeMs);
  const shapes: Array<{ x: number; y: number; rx: number; ry: number; color: string; alpha: number }> = [];
  if (def.id === 'aurora-night') {
    for (let i = 0; i < 38; i++) {
      const radius = i % 4 ? 1.3 : 2.2;
      shapes.push({ x: b.left + 18 + ((i * 127) % Math.floor(width - 36)), y: b.top + 16 + ((i * 47) % 100), rx: radius, ry: radius, color: '#fff5d8', alpha: 0.4 + (Math.sin(timeMs / 1100 + i * 1.7) + 1) * 0.3 });
    }
  } else {
    const drift = Math.sin(timeMs / 11000) * 28;
    const lit = '#ffffff', shade = mix(def.sky, '#ffffff', 0.55);
    const clouds: Array<[number, number, number, number]> = [
      [b.left + 135 + drift, b.top + 58, 1, 0],
      [b.right - 150 - drift * 0.75, b.top + 82, 0.78, 1],
      [(b.left + b.right) / 2 + 40 + drift * 0.5, b.top + 34, 0.5, 2],
    ];
    // shaded undersides first, then the lit puffs nudged up: a flat two-tone cloud
    for (const [pass, color, dy] of [[0, shade, 0], [1, lit, -3.5]] as const) {
      for (const [x, y, k, form] of clouds) {
        for (const [px, py, rx, ry] of CLOUDS[form]) {
          shapes.push({ x: x + px * k, y: y + (py + (pass ? dy : 0)) * k, rx: rx * k, ry: ry * k, color, alpha: 1 });
        }
      }
    }
  }
  return shapes;
}

export function renderExterior(room: RoomShape, resolution = 1, includeMotion = true) {
  const def = exteriorById(room.environmentSettings.exterior);
  if (!def) return undefined;
  const b = exteriorBounds(room), width = b.right - b.left, height = b.bottom - b.top;
  if (isSeasonalExterior(def.id)) return renderSeasonalExterior(room, b, resolution, includeMotion);
  const res = Math.min(resolution, 4096 / width, 4096 / height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * res); canvas.height = Math.ceil(height * res);
  const c = canvas.getContext('2d')!;
  c.scale(res, res); c.translate(-b.left, -b.top);
  const night = def.id === 'aurora-night';
  const poly = (points: number[][], fill: string) => {
    c.beginPath(); points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fillStyle = fill; c.fill();
  };
  const oval = (x: number, y: number, rx: number, ry: number, fill: string) => {
    c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fillStyle = fill; c.fill();
  };
  const rect = (x: number, y: number, w: number, h: number, fill: string) => { c.fillStyle = fill; c.fillRect(x, y, w, h); };
  const horizon = b.top + 180;
  rect(b.left, b.top, width, height, def.sky);
  if (night) {
    for (let band = 0; band < 3; band++) {
      const pts: number[][] = [];
      for (let i = 0; i <= 32; i++) pts.push([b.left + width * i / 32, b.top + 65 + Math.sin(i / 7 + band * 0.5) * 28 + band * 16]);
      for (let i = 32; i >= 0; i--) pts.push([b.left + width * i / 32, b.top + 82 + Math.sin(i / 7 + band * 0.5) * 28 + band * 16]);
      poly(pts, ['#4b9e9a', '#78c5b1', '#8998c6'][band]);
    }
    oval(b.right - 95, b.top + 52, 17, 17, '#fff0c8');
    oval(b.right - 88, b.top + 47, 15, 15, def.sky);
  }
  if (includeMotion) for (const s of exteriorSky(room)) {
    c.globalAlpha = s.alpha; oval(s.x, s.y, s.rx, s.ry, s.color);
  }
  c.globalAlpha = 1;
  drawTerrain(c, def.id, def.sky, b, horizon, night);
  drawYard(c, room, night);
  const haze = night ? '#8ea3c0' : mix(def.sky, '#ffffff', 0.25);
  for (const o of layoutScenery(room, def.id, b, horizon)) {
    const { art, x, y, s } = o;
    // contact shadow, light from the upper left
    const rx = art.radius * 68 * s * 1.08;
    c.globalAlpha = 0.85 * (1 - o.fade);
    oval(x + rx * 0.14, y + 1, rx, rx * 0.5, night ? '#9fb4c6' : '#d0dfe2');
    c.globalAlpha = 1;
    if (o.lit) for (const [gx, gy] of art.glows) glow(c, x + gx * s, y + gy * s, (night ? 34 : 20) * s, night ? 0.5 : 0.28);
    paintHazed(c, art, x, y, s, haze, o.fade, res);
    if (night && o.lit && o.kind === 'lamp') { c.globalAlpha = 0.35; oval(x, y + 2, 30 * s, 15 * s, '#ffe7b0'); c.globalAlpha = 1; }
  }
  for (let i = 0; i < 45; i++) {
    const x = b.left + 14 + ((i * 83) % Math.floor(width - 28)), y = b.top + 22 + ((i * 71) % Math.floor(height - 44));
    oval(x, y, i % 3 ? 1.7 : 2.5, i % 3 ? 1.7 : 2.5, '#ffffff');
  }
  return { canvas, originX: b.left, originY: b.top, res };
}

const previews = new Map<string, string>();
export function exteriorThumb(id: string) {
  if (!previews.has(id)) {
    const art = renderExterior({ size: { w: 3, d: 3 }, wallData: { height: 2, left: { visible: true, wallpaper: '' }, right: { visible: true, wallpaper: '' } }, environmentSettings: { background: '', exterior: id } }, 0.5);
    if (art) previews.set(id, art.canvas.toDataURL());
  }
  return previews.get(id);
}

// ---------------------------------------------------------------- scenery layout
type Bounds = ReturnType<typeof exteriorBounds>;

interface Placed {
  kind: SceneryKind;
  art: SceneryArt;
  x: number;
  y: number;
  s: number;
  fade: number;
  lit: boolean;
}

const DAY: SceneryPalette = { pine: '#3f7f68', snow: '#f7f8f3', trunk: '#8a6552', wall: '#c98a74', roof: '#7d4f4c', trim: '#f3ebdd', door: '#76524f', window: '#ffd98c', iron: '#4f5967', ribbon: '#c84d58' };
const NIGHT: SceneryPalette = { pine: '#2f6563', snow: '#e3ecf3', trunk: '#5f4b50', wall: '#a7808a', roof: '#5a4458', trim: '#d8dde8', door: '#4d3c4a', window: '#ffd27a', iron: '#3b4354', ribbon: '#b5495b' };
const PINES = ['#3f7f68', '#4b8a6c', '#356f66'];
const HOUSES: Array<Pick<SceneryPalette, 'wall' | 'roof'>> = [
  { wall: '#c98a74', roof: '#7d4f4c' },
  { wall: '#8fb3a6', roof: '#55707a' },
  { wall: '#dcbc8c', roof: '#a3604d' },
  { wall: '#97a3c2', roof: '#5b5f86' },
  { wall: '#cf959a', roof: '#6f4a5a' },
];

interface Plan { kind: SceneryKind[]; count: number; far?: boolean }
const PLANS: Record<string, Plan[]> = {
  'snow-pines': [
    { kind: ['pine', 'slim-pine', 'pine', 'small-pine'], count: 12 },
    { kind: ['shrub'], count: 4 },
  ],
  'christmas-town': [
    { kind: ['cottage', 'townhouse', 'cottage-side'], count: 6, far: true },
    { kind: ['lamp'], count: 3 },
    { kind: ['pine', 'slim-pine', 'small-pine'], count: 7 },
    { kind: ['shrub'], count: 4 },
  ],
  'aurora-night': [
    { kind: ['cottage-side'], count: 1, far: true },
    { kind: ['slim-pine', 'pine', 'slim-pine', 'small-pine'], count: 10 },
    { kind: ['shrub'], count: 3 },
  ],
};

const group = (k: SceneryKind) => (k.includes('pine') ? 'tree' : k === 'shrub' ? 'shrub' : 'built');

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h;
}

// ---------------------------------------------------------------- terrain
/**
 * Two ranges of faceted mountains (lit left face, shaded right face, snow caps with a
 * jagged hem), then rolling snow hills that get lighter toward the viewer. All flat paint.
 */
function drawTerrain(c: CanvasRenderingContext2D, id: string, sky: string, b: Bounds, horizon: number, night: boolean) {
  const width = b.right - b.left;
  const rand = rng(hash(`terrain:${id}:${Math.round(width)}`));
  const ink = night ? '#8da0c0' : '#6f93a8';
  const deep = night ? '#3d4f74' : '#567a92';
  const ranges = [
    { lit: mix(sky, ink, night ? 0.3 : 0.26), shade: mix(sky, deep, night ? 0.3 : 0.36), height: [90, 138], base: horizon + 6, gap: 300 },
    { lit: mix(sky, ink, night ? 0.5 : 0.48), shade: mix(sky, deep, night ? 0.55 : 0.6), height: [38, 70], base: horizon + 10, gap: 210 },
  ];
  const snowLit = night ? '#d7e2ef' : '#f7faf9';
  for (const range of ranges) {
    const snowShade = mix(snowLit, range.shade, 0.38);
    let x = b.left - 40 - rand() * 60;
    while (x < b.right + 40) {
      const h = range.height[0] + rand() * (range.height[1] - range.height[0]);
      const hw = h * (1.25 + rand() * 0.55);
      mountain(c, x, range.base, h, hw, hw * (0.85 + rand() * 0.4), rand, range.lit, range.shade, snowLit, snowShade);
      x += range.gap * (0.65 + rand() * 0.7);
    }
  }
  // rolling snow hills, back to front
  const hills = night
    ? [['#a9bbd0', horizon - 22, 20], ['#c5d5e2', horizon - 6, 14], ['#d9e7ed', horizon + 4, 7]]
    : [['#cadde3', horizon - 24, 20], ['#dde9eb', horizon - 7, 14], ['#edf4f2', horizon + 4, 7]];
  for (const [color, top, amp] of hills as Array<[string, number, number]>) rolling(c, b, top, amp, rand, color);
  // a soft lighter drift along the very front
  rolling(c, b, b.bottom - 70, 14, rand, night ? '#e6eef3' : '#f8fbf6');
}

function mountain(
  c: CanvasRenderingContext2D, px: number, base: number, h: number, hwL: number, hwR: number,
  rand: () => number, lit: string, shade: string, snowLit: string, snowShade: string,
) {
  const py = base - h, tip = 0.07;
  const L: [number, number] = [px - hwL, base], R: [number, number] = [px + hwR, base];
  const onLeft = (t: number): [number, number] => [px - hwL * t, py + h * t];
  const onRight = (t: number): [number, number] => [px + hwR * t, py + h * t];
  const outline = () => {
    c.beginPath();
    c.moveTo(...L);
    c.lineTo(...onLeft(tip));
    c.quadraticCurveTo(px, py - h * 0.01, ...onRight(tip));
    c.lineTo(...R);
    c.closePath();
  };
  // the ridge that splits lit and shade wanders a little on its way down
  const ridge: Array<[number, number]> = [[px, py - 2]];
  for (const t of [0.3, 0.55, 0.8]) ridge.push([px + hwR * (0.05 + (rand() - 0.4) * 0.12) * t * 2, py + h * t]);
  ridge.push([px + hwR * 0.22, base]);
  // snow cap with a jagged hem
  const capT = 0.28 + rand() * 0.1;
  const cap = () => {
    c.beginPath();
    c.moveTo(...onLeft(capT));
    c.lineTo(...onLeft(tip));
    c.quadraticCurveTo(px, py - h * 0.01, ...onRight(tip));
    c.lineTo(...onRight(capT));
    const [x0, y0] = onLeft(capT), [x1, y1] = onRight(capT);
    const teeth = 4;
    for (let i = teeth * 2 - 1; i >= 1; i--) {
      const f = i / (teeth * 2), down = i % 2 ? h * (0.06 + rand() * 0.05) : 0;
      c.lineTo(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f + down);
    }
    c.closePath();
  };
  outline(); c.fillStyle = lit; c.fill();
  cap(); c.fillStyle = snowLit; c.fill();
  c.save();
  c.beginPath();
  c.moveTo(px, py - 4);
  for (const p of ridge) c.lineTo(...p);
  c.lineTo(R[0] + 4, base + 4);
  c.lineTo(R[0] + 4, py - 4);
  c.closePath();
  c.clip();
  outline(); c.fillStyle = shade; c.fill();
  cap(); c.fillStyle = snowShade; c.fill();
  c.restore();
}

/** A smooth hill line across the whole width (midpoint quadratic curves), filled to the bottom. */
function rolling(c: CanvasRenderingContext2D, b: Bounds, top: number, amp: number, rand: () => number, color: string) {
  const width = b.right - b.left;
  const n = Math.max(4, Math.round(width / 260));
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= n; i++) pts.push([b.left - 30 + (width + 60) * i / n, top + (rand() - 0.5) * 2 * amp]);
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    c.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  c.lineTo(...pts[pts.length - 1]);
  c.lineTo(b.right + 30, b.bottom + 10);
  c.lineTo(b.left - 30, b.bottom + 10);
  c.closePath();
  c.fillStyle = color;
  c.fill();
}

const sx = (x: number, y: number) => (x - y) * HALF_W;
const sy = (x: number, y: number, z = 0) => (x + y) * HALF_H - z * ENGINE.zPx;

/** The room's screen silhouette: wall tops, back floor edges and front floor edges (with slab). */
function silhouette(room: RoomShape) {
  const { w, d } = room.size, t = ENGINE.wallThickness, H = room.wallData.height;
  const xl = sx(-t, d), xr = sx(w, -t), slab = ENGINE.slabThickness * ENGINE.zPx;
  const lerp = (x: number, x0: number, y0: number, x1: number, y1: number) => y0 + (y1 - y0) * (x - x0) / (x1 - x0 || 1);
  const back = (x: number, z: number) => x <= sx(-t, -t)
    ? lerp(x, xl, sy(-t, d, z), sx(-t, -t), sy(-t, -t, z))
    : lerp(x, sx(-t, -t), sy(-t, -t, z), xr, sy(w, -t, z));
  const fx = sx(w, d);
  return {
    xl, xr,
    top: (x: number) => back(x, H) - 4,
    back: (x: number) => back(x, 0),
    front: (x: number) => (x <= fx ? lerp(x, sx(0, d), sy(0, d), fx, sy(w, d)) : lerp(x, fx, sy(w, d), sx(w, 0), sy(w, 0))) + slab + 6,
  };
}

function layoutScenery(room: RoomShape, id: string, b: Bounds, horizon: number): Placed[] {
  const plans = PLANS[id];
  if (!plans) return [];
  const night = id === 'aurora-night';
  const base = night ? NIGHT : DAY;
  const sil = silhouette(room);
  const width = b.right - b.left, depth = b.bottom - horizon;
  const area = Math.min(3, Math.max(0.7, (width * (b.bottom - b.top)) / (1108 * 783)));
  const rand = rng(hash(`${id}:${room.size.w}x${room.size.d}:${room.wallData.height}`));
  const placed: Placed[] = [];
  let houseIndex = 0;

  const fits = (o: Placed) => {
    const a = o.art, L = o.x + a.left * o.s, R = o.x + a.right * o.s, T = o.y + a.top * o.s;
    if (L < b.left + 4 || R > b.right - 4 || T < b.top + 24 || o.y > b.bottom - 6 || o.y < horizon + 10) return false;
    const behind = o.y < sil.back(Math.min(Math.max(o.x, sil.xl), sil.xr));
    if (R > sil.xl - 6 && L < sil.xr + 6) {
      const inside = o.x > sil.xl && o.x < sil.xr && o.y >= sil.back(o.x) && o.y <= sil.front(o.x);
      if (inside) return false;
      for (let i = 0; i <= 8; i++) {
        const x = L + (R - L) * i / 8;
        if (x < sil.xl - 6 || x > sil.xr + 6) continue;
        const cx = Math.min(Math.max(x, sil.xl), sil.xr);
        // behind the room: at least three quarters must show above the walls
        if (behind) { if (T + (o.y - T) * 0.75 > sil.top(cx)) return false; }
        // in front: never under the floor
        else if (T < sil.front(cx)) return false;
      }
    }
    for (const q of placed) {
      const dx = o.x - q.x, dy = (o.y - q.y) * 2;
      // groves may touch a little; otherwise everything keeps clear space around it
      const soft = group(o.kind) !== 'built' && group(q.kind) !== 'built';
      const need = (o.art.radius * o.s + q.art.radius * q.s) * 68 * (soft ? 1.05 : 1.15);
      if (Math.hypot(dx, dy) < need) return false;
      if (o.kind === 'lamp' && q.kind === 'lamp' && Math.hypot(dx, dy) < 220) return false;
    }
    return true;
  };

  // groves beside the room's left and right corners frame it, whatever the room size
  const groves: Array<[number, number]> = [
    [sil.xl - 40 - rand() * 50, sy(0, room.size.d) + 10 + rand() * 30],
    [sil.xr + 40 + rand() * 50, sy(room.size.w, 0) + 10 + rand() * 30],
  ];
  for (const plan of plans) {
    const target = Math.round(plan.count * area);
    let made = 0;
    for (let attempt = 0; attempt < target * 60 && made < target; attempt++) {
      const kind = plan.kind[Math.floor(rand() * plan.kind.length)];
      const trees = group(kind) === 'tree';
      let x: number, y: number;
      const others = placed.filter((q) => group(q.kind) === 'tree');
      if (trees && made < 4 && attempt < 120) {
        const [gx, gy] = groves[made % 2];
        x = gx + (rand() - 0.5) * 140; y = gy + (rand() - 0.5) * 60;
      } else if (trees && others.length && rand() < 0.25) {
        // an occasional pair instead of an even scatter
        const q = others[Math.floor(rand() * others.length)];
        x = q.x + (rand() - 0.5) * 220 * q.s; y = q.y + (rand() - 0.5) * 90 * q.s;
      } else {
        x = b.left + rand() * width;
        const u = rand();
        y = horizon + 10 + depth * (plan.far ? 0.6 * Math.pow(u, 1.4) : kind === 'lamp' ? 0.25 + 0.55 * u : u);
      }
      const t = Math.min(1, Math.max(0, (y - horizon) / depth));
      const s = 0.42 + 0.7 * Math.pow(t, 0.85);
      const fade = 0.6 * Math.pow(1 - t, 1.7);
      let pal: SceneryPalette = { ...base, pine: night ? base.pine : PINES[Math.floor(rand() * PINES.length)] };
      if (kind === 'cottage' || kind === 'townhouse' || kind === 'cottage-side') {
        const h = HOUSES[houseIndex % HOUSES.length];
        pal = { ...pal, ...(night ? { wall: mix(h.wall, '#3c4a6e', 0.35), roof: mix(h.roof, '#2b3150', 0.3) } : h) };
      }
      const o: Placed = { kind, art: sceneryArt(kind, pal), x: Math.round(x), y: Math.round(y), s, fade, lit: group(kind) === 'built' };
      if (!fits(o)) continue;
      placed.push(o);
      made++;
      if (kind !== 'lamp' && group(kind) === 'built') houseIndex++;
    }
  }
  return placed.sort((p, q) => p.y - q.y || p.x - q.x);
}

/** A slightly brighter patch of packed snow around the room, so it stands on the ground. */
function drawYard(c: CanvasRenderingContext2D, room: RoomShape, night: boolean) {
  const { w, d } = room.size, m0 = 0.9, m1 = 1.5, r = 0.9;
  const P = (x: number, y: number): [number, number] => [sx(x, y), sy(x, y)];
  const x0 = -m0, y0 = -m0, x1 = w + m1, y1 = d + m1;
  const pts: Array<[number, number]> = [];
  const corner = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i <= 6; i++) {
      const a = a0 + (i / 6) * Math.PI / 2;
      pts.push(P(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
    }
  };
  corner(x1 - r, y0 + r, -Math.PI / 2);
  corner(x1 - r, y1 - r, 0);
  corner(x0 + r, y1 - r, Math.PI / 2);
  corner(x0 + r, y0 + r, Math.PI);
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fillStyle = night ? '#e4eef4' : '#f7faf6';
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = night ? '#c5d6e2' : '#dbe7e6';
  c.stroke();
}

let scratch: HTMLCanvasElement | undefined;
/**
 * Distant scenery recedes into the sky: the model is painted on a scratch canvas and tinted
 * toward the haze colour (only where it has paint), so one cached model serves every distance.
 */
function paintHazed(c: CanvasRenderingContext2D, art: SceneryArt, x: number, y: number, s: number, haze: string, fade: number, res: number) {
  if (fade < 0.02) { paintArt(c, art, x, y, s); return; }
  const pad = 2;
  const w = Math.ceil((art.right - art.left) * s * res) + pad * 2, h = Math.ceil((art.bottom - art.top) * s * res) + pad * 2;
  scratch ??= document.createElement('canvas');
  if (scratch.width < w || scratch.height < h) { scratch.width = Math.max(scratch.width, w); scratch.height = Math.max(scratch.height, h); }
  const t = scratch.getContext('2d')!;
  t.setTransform(1, 0, 0, 1, 0, 0);
  t.globalCompositeOperation = 'source-over';
  t.globalAlpha = 1;
  t.clearRect(0, 0, w, h);
  t.setTransform(res, 0, 0, res, pad - art.left * s * res, pad - art.top * s * res);
  paintArt(t, art, 0, 0, s);
  t.setTransform(1, 0, 0, 1, 0, 0);
  t.globalCompositeOperation = 'source-atop';
  t.globalAlpha = fade;
  t.fillStyle = haze;
  t.fillRect(0, 0, w, h);
  t.globalCompositeOperation = 'source-over';
  t.globalAlpha = 1;
  c.drawImage(scratch, 0, 0, w, h, x + art.left * s - pad / res, y + art.top * s - pad / res, w / res, h / res);
}

function glow(c: CanvasRenderingContext2D, x: number, y: number, r: number, a: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,222,150,${a})`);
  g.addColorStop(1, 'rgba(255,222,150,0)');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}
