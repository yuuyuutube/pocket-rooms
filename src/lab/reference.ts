/**
 * Production reference images (pure SVG strings, no DOM): the exact canvas an artist or an
 * image AI should draw a piece of furniture on. The canvas size, anchor pixel and scale
 * returned here are the numbers that go into the furniture JSON, so a drawing made on the
 * template imports with no manual alignment.
 *
 * Contents: floor grid, footprint, height box (dashed), height ruler, anchor cross,
 * surfaces, facing arrow, light direction, two-head mannequin for scale.
 * Used by the AI brief (browser, rasterised by canvas) and scripts/reference-assets.ts (resvg).
 */
import { ENGINE, HALF_H, HALF_W } from '../engine/config';
import { rotateVec, rotatedSize, rotateLocalRect } from '../engine/geometry';
import type { LocalRect, PlacementType, Rotation } from '../model/types';
import { FIGURE_SVG, CHARACTER_HEIGHT } from '../dev/scaleReference';

export interface ReferenceSpec {
  footprint: { w: number; d: number };
  height: number;
  placementType: PlacementType;
  surfaces?: Array<{ rect: LocalRect; z: number }>;
  /** Output px per world px (2 = the recommended 2x art). */
  pxPerWorld?: number;
  /** Draw the two-head mannequin and a 1-unit cube for scale. */
  scaleRefs?: boolean;
  /** Only the drawing guides (no mannequin, lighter grid): for a template to paint over. */
  template?: boolean;
  /** Existing art drawn under the guides (world px, anchor = footprint centre at the base). */
  art?: { svg: string; width: number; height: number; anchorX: number; anchorY: number };
}

export interface ReferenceImage {
  svg: string;
  /** Output size in px. */
  width: number;
  height: number;
  /** Anchor pixel = footprint centre at the base, in output px (goes into ImageView.anchor). */
  anchor: { x: number; y: number };
  /** ImageView.scale for a drawing made on this canvas. */
  scale: number;
}

type P = [number, number];
const pj = (x: number, y: number, z: number): P => [(x - y) * HALF_W, (x + y) * HALF_H - z * ENGINE.zPx];
const f = (n: number) => Math.round(n * 100) / 100;
const pts = (ps: P[]) => ps.map((p) => `${f(p[0])},${f(p[1])}`).join(' ');

const C = {
  grid: '#dfe3ea', foot: '#ffd8e0', footLine: '#f08ca3', box: '#e0607d', ruler: '#8a7a96',
  surface: '#7cc4f0', anchor: '#e5384f', facing: '#3aa57a', light: '#f3b632', wall: '#eef0f4',
};

export function referenceImage(spec: ReferenceSpec, rotation: Rotation): ReferenceImage {
  const k = spec.pxPerWorld ?? 2;
  const wall = spec.placementType === 'wall';
  const rot = (wall ? rotation % 2 : rotation) as Rotation;
  const { w, d } = spec.footprint;
  const s = rotatedSize(w, d, rot);
  const hx = s.w / 2, hy = s.d / 2, H = spec.height;
  const parts: string[] = [];
  const xs: number[] = [], ys: number[] = [];
  const track = (...ps: P[]) => { for (const p of ps) { xs.push(p[0]); ys.push(p[1]); } };

  // ---- wall plane behind wall items (right wall: plane y = -hy; left wall: plane x = -hx)
  if (wall) {
    const span = Math.max(2, Math.ceil(s.w + 2), Math.ceil(s.d + 2));
    const wh = Math.max(H + 0.75, 1.5);
    const q: P[] = rot === 0
      ? [pj(-span / 2, -hy, -0.25), pj(span / 2, -hy, -0.25), pj(span / 2, -hy, wh), pj(-span / 2, -hy, wh)]
      : [pj(-hx, -span / 2, -0.25), pj(-hx, span / 2, -0.25), pj(-hx, span / 2, wh), pj(-hx, -span / 2, wh)];
    parts.push(`<polygon points="${pts(q)}" fill="${C.wall}"/>`);
    track(...q);
  }

  // ---- floor grid: one tile ring around the footprint, aligned to its min corner
  if (!wall) {
    const ring = spec.template ? 1 : 2;
    const x0 = -hx - ring, x1 = hx + ring, y0 = -hy - ring, y1 = hy + ring;
    const lines: string[] = [];
    for (let x = x0; x <= x1 + 1e-6; x += 1) lines.push(`M${pts([pj(x, y0, 0)])}L${pts([pj(x, y1, 0)])}`);
    for (let y = y0; y <= y1 + 1e-6; y += 1) lines.push(`M${pts([pj(x0, y, 0)])}L${pts([pj(x1, y, 0)])}`);
    parts.push(`<path d="${lines.join('')}" stroke="${C.grid}" stroke-width="1" fill="none"/>`);
    track(pj(x0, y0, 0), pj(x1, y0, 0), pj(x1, y1, 0), pj(x0, y1, 0));
  }

  // ---- footprint and height box
  const base: P[] = [pj(-hx, -hy, 0), pj(hx, -hy, 0), pj(hx, hy, 0), pj(-hx, hy, 0)];
  const top: P[] = [pj(-hx, -hy, H), pj(hx, -hy, H), pj(hx, hy, H), pj(-hx, hy, H)];
  track(...base, ...top);
  parts.push(`<polygon points="${pts(base)}" fill="${C.foot}" stroke="${C.footLine}" stroke-width="1.5"/>`);
  if (spec.art) {
    const a = spec.art;
    parts.push(a.svg.replace('<svg ', `<svg x="${f(-a.anchorX)}" y="${f(-a.anchorY)}" `));
    track([-a.anchorX, -a.anchorY], [a.width - a.anchorX, a.height - a.anchorY]);
  }
  const dash = 'stroke-dasharray="5 4"';
  // hidden edges (behind): back corner vertical and back edges of the base
  parts.push(`<path d="M${pts([base[0]])}L${pts([top[0]])}" stroke="${C.box}" stroke-width="1" opacity="0.35" ${dash} fill="none"/>`);
  parts.push(`<path d="M${pts([base[1]])}L${pts([top[1]])}M${pts([base[2]])}L${pts([top[2]])}M${pts([base[3]])}L${pts([top[3]])}" stroke="${C.box}" stroke-width="1.2" ${dash} fill="none"/>`);
  parts.push(`<polygon points="${pts(top)}" fill="none" stroke="${C.box}" stroke-width="1.2" ${dash}/>`);

  // ---- surfaces
  for (const sf of spec.surfaces ?? []) {
    const r = rotateLocalRect(sf.rect, w, d, rot);
    const q: P[] = [pj(r.x0 - hx, r.y0 - hy, sf.z), pj(r.x1 - hx, r.y0 - hy, sf.z), pj(r.x1 - hx, r.y1 - hy, sf.z), pj(r.x0 - hx, r.y1 - hy, sf.z)];
    parts.push(`<polygon points="${pts(q)}" fill="${C.surface}" fill-opacity="0.35" stroke="${C.surface}" stroke-width="1.5"/>`);
  }

  // ---- height ruler on the left corner: big tick per unit, small per 1/4
  const rb = pj(-hx, hy, 0);
  const rx = rb[0] - 14;
  const top1 = Math.max(H, 0.25);
  let ticks = `M${f(rx)},${f(rb[1])}L${f(rx)},${f(rb[1] - top1 * ENGINE.zPx)}`;
  for (let z = 0; z <= top1 + 1e-6; z += 0.25) {
    const big = Math.abs(z - Math.round(z)) < 1e-6;
    const y = rb[1] - z * ENGINE.zPx;
    ticks += `M${f(rx - (big ? 6 : 3))},${f(y)}L${f(rx)},${f(y)}`;
  }
  parts.push(`<path d="${ticks}" stroke="${C.ruler}" stroke-width="1.2" fill="none"/>`);
  track([rx - 8, rb[1]]);

  // ---- facing arrow (rotation 0 faces +y, the viewer's lower left)
  if (!wall) {
    const [fx, fy] = rotateVec(0, 1, rot);
    const reach = (Math.abs(fx) * hx + Math.abs(fy) * hy) + 0.45;
    const a = pj(fx * (reach - 0.3), fy * (reach - 0.3), 0), b = pj(fx * reach, fy * reach, 0);
    const [px, py] = rotateVec(fx, fy, 1);
    const l = pj(fx * (reach - 0.15) + px * 0.09, fy * (reach - 0.15) + py * 0.09, 0);
    const r2 = pj(fx * (reach - 0.15) - px * 0.09, fy * (reach - 0.15) - py * 0.09, 0);
    parts.push(`<path d="M${pts([a])}L${pts([b])}" stroke="${C.facing}" stroke-width="2.5" stroke-linecap="round"/><polygon points="${pts([b, l, r2])}" fill="${C.facing}"/>`);
    track(b);
  }

  // ---- scale references
  if (spec.scaleRefs !== false && !spec.template) {
    const fxw = hx + 1.1, fyw = -hy + 0.2;
    const [cx, cy] = pj(fxw, fyw, 0);
    parts.push(`<g transform="translate(${f(cx)} ${f(cy)})">${FIGURE_SVG}</g>`);
    track([cx - 20, cy - CHARACTER_HEIGHT * ENGINE.zPx - 4], [cx + 20, cy + 6]);
  }

  // ---- anchor
  parts.push(`<g stroke="${C.anchor}" stroke-width="1.6"><path d="M-7,0L7,0M0,-7L0,7"/><circle cx="0" cy="0" r="3.2" fill="none"/></g>`);

  // ---- bounds and light marker in the top-left corner
  const m = 18;
  let left = Math.min(...xs) - m, right = Math.max(...xs) + m, topY = Math.min(...ys) - m - 26, bottom = Math.max(...ys) + m;
  left = Math.floor(left); topY = Math.floor(topY); right = Math.ceil(right); bottom = Math.ceil(bottom);
  const lx = left + 16, ly = topY + 16;
  parts.push(`<circle cx="${lx}" cy="${ly}" r="6" fill="${C.light}"/><path d="M${lx + 9},${ly + 5}L${lx + 26},${ly + 14}" stroke="${C.light}" stroke-width="2.5" stroke-linecap="round"/><polygon points="${lx + 30},${ly + 16} ${lx + 21},${ly + 16} ${lx + 26},${ly + 9}" fill="${C.light}"/>`);

  const W = (right - left) * k, Hh = (bottom - topY) * k;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${f(W)}" height="${f(Hh)}" viewBox="${left} ${topY} ${right - left} ${bottom - topY}">`
    + (spec.template ? '' : `<rect x="${left}" y="${topY}" width="${right - left}" height="${bottom - topY}" fill="#ffffff"/>`)
    + parts.join('') + '</svg>';
  return { svg, width: Math.round(W), height: Math.round(Hh), anchor: { x: -left * k, y: -topY * k }, scale: 1 / k };
}

/** Side by side sheet of every requested rotation (for briefs and the repo reference folder). */
export function referenceSheet(spec: ReferenceSpec, rotations: Rotation[]): { svg: string; width: number; height: number } {
  const imgs = rotations.map((r) => referenceImage({ ...spec, pxPerWorld: 1 }, r));
  const gap = 24;
  const width = imgs.reduce((a, i) => a + i.width, 0) + gap * (imgs.length + 1);
  const height = Math.max(...imgs.map((i) => i.height)) + gap * 2;
  let x = gap;
  const body = imgs.map((i) => {
    const g = i.svg.replace('<svg ', `<svg x="${x}" y="${gap}" `);
    x += i.width + gap;
    return g;
  }).join('');
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="#ffffff"/>${body}</svg>`, width, height };
}
