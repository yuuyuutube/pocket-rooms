/**
 * Procedural isometric art toolkit.
 *
 * Built-in furniture is authored as a small set of 3D primitives in the definition's
 * local frame (rotation 0, footprint centred on the origin, +y = front, z = up).
 * The renderer rotates the primitives, depth sorts them and emits a toon shaded SVG.
 * Because the art is 3D-described, every rotation is a correct new view instead of a
 * flipped / rotated bitmap. The output is plain SVG: the engine never sees primitives.
 */
import { ENGINE, HALF_H, HALF_W } from '../engine/config';
import { rotateVec } from '../engine/geometry';
import { depthSort } from '../engine/depthSort';
import { lighten, outlineOf, rgba, shade } from './color';

export type P3 = [number, number, number];
export type P2 = [number, number];

const ZP = ENGINE.zPx;
const KX = HALF_W * Math.SQRT2; // screen half-width of a unit circle
const KY = HALF_H * Math.SQRT2; // screen half-height of a unit circle
const VIEW: P3 = [1, 1, 1];
const LIGHT: P3 = norm([-0.35, 0.75, 1.15]);
const B_LEFT = dot([0, 1, 0], LIGHT);
const B_TOP = dot([0, 0, 1], LIGHT);

export const LINE_W = 1.5;

export interface Decal {
  pts: P3[];
  fill?: string;
  stroke?: string;
  width?: number;
  /** Polyline instead of polygon. */
  open?: boolean;
  /** Explicit facing for culling (defaults to the polygon normal). Use [0,0,0] to never cull. */
  normal?: P3;
  /** Apply face lighting to the fill colour. */
  tone?: boolean;
  opacity?: number;
}

interface BasePrim {
  decals: Decal[];
  outline: boolean;
  /** Higher layers always draw after lower ones (escape hatch for tricky overlaps). */
  layer: number;
}

export interface PolyPrim extends BasePrim {
  kind: 'poly';
  verts: P3[];
  faces: number[][];
  color: string;
  topColor?: string;
  /** Per-face colour overrides keyed by face index. */
  faceColors?: Record<number, string>;
}

export interface LathePrim extends BasePrim {
  kind: 'lathe';
  c: P2;
  z: number;
  /** [dz, radius] pairs from bottom to top. */
  profile: Array<[number, number]>;
  color: string;
  top: 'closed' | 'open' | 'none';
  topColor?: string;
  innerColor?: string;
  liquid?: { color: string; depth: number };
  bands: Array<{ z0: number; z1: number; color: string }>;
}

export interface BallPrim extends BasePrim {
  kind: 'ball';
  c: P3;
  r: number;
  color: string;
}

/** Thick tube-like stroke (handles, antennas, stems). */
export interface StrokePrim extends BasePrim {
  kind: 'stroke';
  pts: P3[];
  color: string;
  width: number;
}

export type Prim = PolyPrim | LathePrim | BallPrim | StrokePrim;

interface Opts {
  outline?: boolean;
  decals?: Decal[];
  layer?: number;
  top?: string;
  faces?: Record<number, string>;
}

// ---------------------------------------------------------------- vectors
function dot(a: P3, b: P3) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function sub(a: P3, b: P3): P3 { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function norm(a: P3): P3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
function newell(pts: P3[]): P3 {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    x += (a[1] - b[1]) * (a[2] + b[2]);
    y += (a[2] - b[2]) * (a[0] + b[0]);
    z += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return norm([x, y, z]);
}
function centroid(pts: P3[]): P3 {
  const c: P3 = [0, 0, 0];
  for (const p of pts) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
  return [c[0] / pts.length, c[1] / pts.length, c[2] / pts.length];
}

export const proj = (p: P3): P2 => [(p[0] - p[1]) * HALF_W, (p[0] + p[1]) * HALF_H - p[2] * ZP];

/** Toon-ish face colour from a normal. */
export function tone(color: string, n: P3, top?: string): string {
  if (n[2] > 0.92 && top) return top;
  const b = Math.max(0, dot(n, LIGHT));
  if (b >= B_LEFT) {
    const t = Math.min(1, (b - B_LEFT) / (B_TOP - B_LEFT));
    return lighten(color, 0.16 * t);
  }
  const t = 1 - b / B_LEFT;
  return shade(color, 0.3 * t);
}

// ---------------------------------------------------------------- builders
function base(o: Opts | undefined): BasePrim {
  return { decals: o?.decals ?? [], outline: o?.outline ?? true, layer: o?.layer ?? 0 };
}

/** Vertical prism from a convex polygon; optional taper scales the top ring around the centre. */
export function prism(poly: P2[], z0: number, z1: number, color: string, o?: Opts & { taper?: number; shift?: P2 }): PolyPrim {
  const n = poly.length;
  const cx = poly.reduce((s, p) => s + p[0], 0) / n;
  const cy = poly.reduce((s, p) => s + p[1], 0) / n;
  const t = o?.taper ?? 1;
  const sh = o?.shift ?? [0, 0];
  const verts: P3[] = [
    ...poly.map((p): P3 => [p[0], p[1], z0]),
    ...poly.map((p): P3 => [cx + (p[0] - cx) * t + sh[0], cy + (p[1] - cy) * t + sh[1], z1]),
  ];
  const faces: number[][] = [];
  faces.push(poly.map((_, i) => n - 1 - i));
  faces.push(poly.map((_, i) => n + i));
  for (let i = 0; i < n; i++) faces.push([i, (i + 1) % n, n + ((i + 1) % n), n + i]);
  return { kind: 'poly', verts, faces, color, topColor: o?.top, faceColors: o?.faces, ...base(o) };
}

export function rect(x0: number, y0: number, x1: number, y1: number): P2[] {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

export function roundRect(x0: number, y0: number, x1: number, y1: number, r: number, seg = 4): P2[] {
  const rr = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2);
  if (rr <= 1e-4) return rect(x0, y0, x1, y1);
  const out: P2[] = [];
  const corners: Array<[number, number, number]> = [
    [x1 - rr, y0 + rr, -90],
    [x1 - rr, y1 - rr, 0],
    [x0 + rr, y1 - rr, 90],
    [x0 + rr, y0 + rr, 180],
  ];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= seg; i++) {
      const a = ((a0 + (90 * i) / seg) * Math.PI) / 180;
      out.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
  }
  return out;
}

export function ngon(cx: number, cy: number, r: number, n: number, rot = 0): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}

export function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: string, o?: Opts): PolyPrim {
  return prism(rect(x0, y0, x1, y1), z0, z1, color, o);
}

export function rbox(
  x0: number, y0: number, z0: number, x1: number, y1: number, z1: number,
  r: number, color: string, o?: Opts & { seg?: number; taper?: number },
): PolyPrim {
  return prism(roundRect(x0, y0, x1, y1, r, o?.seg ?? 4), z0, z1, color, o);
}

/** Prism extruded along y from a convex polygon in the x-z plane (headboards, arches, wheels). */
export function prismY(polyXZ: P2[], y0: number, y1: number, color: string, o?: Opts): PolyPrim {
  const p = prism(polyXZ, y0, y1, color, o);
  p.verts = p.verts.map(([x, z, y]) => [x, y, z]);
  return p;
}

/** Prism extruded along x from a convex polygon in the y-z plane. */
export function prismX(polyYZ: P2[], x0: number, x1: number, color: string, o?: Opts): PolyPrim {
  const p = prism(polyYZ, x0, x1, color, o);
  p.verts = p.verts.map(([y, z, x]) => [x, y, z]);
  return p;
}

/** Arch / rounded-top outline in a vertical plane: [a0,a1] wide, from z0 up to z1 with a round top. */
export function archShape(a0: number, a1: number, z0: number, z1: number, seg = 10): P2[] {
  const r = (a1 - a0) / 2;
  const cz = Math.max(z0, z1 - r);
  const out: P2[] = [[a0, z0], [a1, z0]];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI;
    out.push([a0 + r + Math.cos(a) * r, cz + Math.sin(a) * Math.min(r, z1 - z0)]);
  }
  return out;
}

/** Double sided flat shape (leaves, petals, paper). */
export function flat(pts: P3[], color: string, o?: Opts & { vein?: boolean }): PolyPrim {
  const n = pts.length;
  const faces = [pts.map((_, i) => i), pts.map((_, i) => n - 1 - i)];
  const p: PolyPrim = { kind: 'poly', verts: pts, faces, color, ...base(o) };
  (p as PolyPrim & { flat: true }).flat = true;
  if (o?.vein) {
    const tip = pts[Math.floor(n / 2)];
    p.decals.push({ pts: [pts[0], tip], stroke: outlineOf(color), width: 0.9, open: true, normal: [0, 0, 0], opacity: 0.55 });
  }
  return p;
}

/** Leaf from a base point along direction `dir` with width direction `side`. */
export function leaf(b: P3, dir: P3, side: P3, len: number, wid: number, color: string, o?: Opts): PolyPrim {
  const pts: P3[] = [];
  const seg = 6;
  const at = (t: number, s: number): P3 => [
    b[0] + dir[0] * len * t + side[0] * s,
    b[1] + dir[1] * len * t + side[1] * s,
    b[2] + dir[2] * len * t + side[2] * s,
  ];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    pts.push(at(t, Math.sin(Math.PI * Math.pow(t, 0.8)) * wid));
  }
  for (let i = seg - 1; i > 0; i--) {
    const t = i / seg;
    pts.push(at(t, -Math.sin(Math.PI * Math.pow(t, 0.8)) * wid));
  }
  // reorder so the polygon starts at the base and the tip sits at the middle index
  return flat(pts, color, { ...o, vein: true });
}

/** Generic hexahedron: 4 bottom corners then 4 top corners, same winding. */
export function hexa(pts: P3[], color: string, o?: Opts): PolyPrim {
  const faces = [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  return { kind: 'poly', verts: pts, faces, color, topColor: o?.top, faceColors: o?.faces, ...base(o) };
}

export function lathe(
  cx: number, cy: number, z: number, profile: Array<[number, number]>, color: string,
  o?: Opts & { open?: boolean; noTop?: boolean; inner?: string; liquid?: { color: string; depth: number }; bands?: Array<{ z0: number; z1: number; color: string }> },
): LathePrim {
  return {
    kind: 'lathe', c: [cx, cy], z, profile, color,
    top: o?.noTop ? 'none' : o?.open ? 'open' : 'closed',
    topColor: o?.top, innerColor: o?.inner, liquid: o?.liquid, bands: o?.bands ?? [],
    ...base(o),
  };
}

export function cyl(cx: number, cy: number, z0: number, z1: number, r: number, color: string, o?: Parameters<typeof lathe>[5]): LathePrim {
  return lathe(cx, cy, z0, [[0, r], [z1 - z0, r]], color, o);
}

export function ball(x: number, y: number, z: number, r: number, color: string, o?: Opts): BallPrim {
  return { kind: 'ball', c: [x, y, z], r, color, ...base(o) };
}

/** Tube stroke through 3D points; `width` in world px. */
export function tube(pts: P3[], color: string, width = 3, o?: Opts): StrokePrim {
  return { kind: 'stroke', pts, color, width, ...base(o) };
}

// ------------------------------------------------------------- decal helpers
/** Circle polygon on a plane spanned by unit vectors u, v. */
export function circ3(c: P3, u: P3, v: P3, r: number, seg = 20, rv = r): P3[] {
  const out: P3[] = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const cu = Math.cos(a) * r;
    const sv = Math.sin(a) * rv;
    out.push([c[0] + u[0] * cu + v[0] * sv, c[1] + u[1] * cu + v[1] * sv, c[2] + u[2] * cu + v[2] * sv]);
  }
  return out;
}

/** Rectangle on the front (+y) face plane y = yf. */
export function frontRect(x0: number, z0: number, x1: number, z1: number, yf: number): P3[] {
  return [[x0, yf, z0], [x0, yf, z1], [x1, yf, z1], [x1, yf, z0]];
}
/** Rectangle on a side (+x) face plane x = xf. */
export function sideRect(y0: number, z0: number, y1: number, z1: number, xf: number): P3[] {
  return [[xf, y0, z0], [xf, y1, z0], [xf, y1, z1], [xf, y0, z1]];
}
/** Rectangle on the top plane z. */
export function topRect(x0: number, y0: number, x1: number, y1: number, z: number): P3[] {
  return [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
}

/** Uniformly scales primitives around the local origin (used to exaggerate small items). */
export function scalePrims(prims: Prim[], k: number): Prim[] {
  if (k === 1) return prims;
  const sp = (p: P3): P3 => [p[0] * k, p[1] * k, p[2] * k];
  const sd = (d: Decal): Decal => ({ ...d, pts: d.pts.map(sp) });
  return prims.map((p): Prim => {
    const decals = p.decals.map(sd);
    if (p.kind === 'poly') return { ...p, verts: p.verts.map(sp), decals };
    if (p.kind === 'lathe') return { ...p, c: [p.c[0] * k, p.c[1] * k], z: p.z * k, profile: p.profile.map(([z, r]) => [z * k, r * k] as [number, number]), bands: p.bands.map((b) => ({ ...b, z0: b.z0 * k, z1: b.z1 * k })), liquid: p.liquid ? { ...p.liquid, depth: p.liquid.depth * k } : undefined, decals };
    if (p.kind === 'stroke') return { ...p, pts: p.pts.map(sp), width: p.width * Math.sqrt(k), decals };
    return { ...p, c: sp(p.c), r: p.r * k, decals };
  });
}

// ---------------------------------------------------------------- rotation
function rotP(p: P3, r: number): P3 {
  const [x, y] = rotateVec(p[0], p[1], r);
  return [x, y, p[2]];
}

function rotateDecal(d: Decal, r: number): Decal {
  return { ...d, pts: d.pts.map((p) => rotP(p, r)), normal: d.normal ? rotP(d.normal, r) : undefined };
}

function rotatePrim(p: Prim, r: number): Prim {
  if (!r) return p;
  const decals = p.decals.map((d) => rotateDecal(d, r));
  if (p.kind === 'poly') return { ...p, verts: p.verts.map((v) => rotP(v, r)), decals };
  if (p.kind === 'lathe') {
    const [x, y] = rotateVec(p.c[0], p.c[1], r);
    return { ...p, c: [x, y], decals };
  }
  if (p.kind === 'stroke') return { ...p, pts: p.pts.map((v) => rotP(v, r)), decals };
  return { ...p, c: rotP(p.c, r), decals };
}

function primBox(p: Prim) {
  if (p.kind === 'poly' || p.kind === 'stroke') {
    const vs = p.kind === 'poly' ? p.verts : p.pts;
    const xs = vs.map((v) => v[0]);
    const ys = vs.map((v) => v[1]);
    const zs = vs.map((v) => v[2]);
    return { x0: Math.min(...xs), y0: Math.min(...ys), z0: Math.min(...zs), x1: Math.max(...xs), y1: Math.max(...ys), z1: Math.max(...zs) };
  }
  if (p.kind === 'lathe') {
    const r = Math.max(...p.profile.map((q) => q[1]));
    const h = p.profile[p.profile.length - 1][0];
    return { x0: p.c[0] - r, y0: p.c[1] - r, z0: p.z, x1: p.c[0] + r, y1: p.c[1] + r, z1: p.z + h };
  }
  return { x0: p.c[0] - p.r, y0: p.c[1] - p.r, z0: p.c[2] - p.r, x1: p.c[0] + p.r, y1: p.c[1] + p.r, z1: p.c[2] + p.r };
}

// ---------------------------------------------------------------- svg writer
const f = (n: number) => (Math.round(n * 100) / 100).toString();

class SvgOut {
  parts: string[] = [];
  defs: string[] = [];
  minX = Infinity; minY = Infinity; maxX = -Infinity; maxY = -Infinity;
  private gid = 0;
  constructor(private uid: string) {}
  grow(x: number, y: number) {
    if (x < this.minX) this.minX = x;
    if (x > this.maxX) this.maxX = x;
    if (y < this.minY) this.minY = y;
    if (y > this.maxY) this.maxY = y;
  }
  pathOf(pts: P2[], closed = true) {
    for (const [x, y] of pts) this.grow(x, y);
    return 'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L') + (closed ? 'Z' : '');
  }
  id(prefix: string) { return `${this.uid}${prefix}${this.gid++}`; }
}

function hull(points: P2[]): P2[] {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: P2[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: P2[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/**
 * Decals face away from their primitive's centre unless an explicit normal is given,
 * so authors never have to care about polygon winding. Decals on flat (double sided)
 * primitives are never culled.
 */
function drawDecals(out: SvgOut, decals: Decal[], center?: P3, flatPrim = false) {
  for (const d of decals) {
    if (d.pts.length < 2) continue;
    let n: P3 = d.normal ?? (d.pts.length >= 3 ? newell(d.pts) : [0, 0, 0]);
    if (!d.normal) {
      if (flatPrim) n = [0, 0, 0];
      else if (center && d.pts.length >= 3) {
        const off = sub(centroid(d.pts), center);
        if (dot(n, off) < 0) n = [-n[0], -n[1], -n[2]];
      }
    }
    if ((n[0] || n[1] || n[2]) && dot(n, VIEW) <= 0.02) continue;
    const p2 = d.pts.map(proj);
    const path = out.pathOf(p2, !d.open);
    const fill = d.fill ? (d.tone ? tone(d.fill, n) : d.fill) : 'none';
    const stroke = d.stroke ? ` stroke="${d.stroke}" stroke-width="${f(d.width ?? 1)}" stroke-linejoin="round" stroke-linecap="round"` : '';
    const op = d.opacity !== undefined ? ` opacity="${f(d.opacity)}"` : '';
    out.parts.push(`<path d="${path}" fill="${d.open ? 'none' : fill}"${stroke}${op}/>`);
  }
}

function drawPoly(out: SvgOut, p: PolyPrim) {
  const c = centroid(p.verts);
  const ol = outlineOf(p.color);
  const vis: Array<{ i: number; n: P3 }> = [];
  p.faces.forEach((face, i) => {
    const pts = face.map((k) => p.verts[k]);
    let n = newell(pts);
    if (dot(n, sub(centroid(pts), c)) < 0) n = [-n[0], -n[1], -n[2]];
    if (dot(n, VIEW) > 1e-3) vis.push({ i, n });
  });
  if ((p as { flat?: boolean }).flat && !vis.length) {
    const pts = p.faces[0].map((k) => p.verts[k]);
    vis.push({ i: 0, n: newell(pts) });
  }
  const normals = new Map(vis.map((v) => [v.i, v.n]));
  for (const { i, n } of vis) {
    const pts = p.faces[i].map((k) => proj(p.verts[k]));
    const fill = p.faceColors?.[i] ?? tone(p.color, n, p.topColor);
    out.parts.push(`<path d="${out.pathOf(pts)}" fill="${fill}" stroke="${fill}" stroke-width="0.6" stroke-linejoin="round"/>`);
  }
  drawDecals(out, p.decals, c, (p as { flat?: boolean }).flat === true);
  if (!p.outline) return;
  // Creases between visible faces.
  const edges = new Map<string, number[]>();
  p.faces.forEach((face, i) => {
    if (!normals.has(i)) return;
    for (let k = 0; k < face.length; k++) {
      const a = face[k];
      const b = face[(k + 1) % face.length];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      const list = edges.get(key) ?? [];
      list.push(i);
      edges.set(key, list);
    }
  });
  const crease: string[] = [];
  for (const [key, fs] of edges) {
    if (fs.length !== 2) continue;
    const n1 = normals.get(fs[0])!;
    const n2 = normals.get(fs[1])!;
    if (dot(n1, n2) > 0.82) continue;
    const [a, b] = key.split('-').map(Number);
    const pa = proj(p.verts[a]);
    const pb = proj(p.verts[b]);
    crease.push(`M${f(pa[0])} ${f(pa[1])}L${f(pb[0])} ${f(pb[1])}`);
  }
  if (crease.length) out.parts.push(`<path d="${crease.join('')}" fill="none" stroke="${rgba(ol, 0.42)}" stroke-width="1" stroke-linecap="round"/>`);
  const h = hull(p.verts.map(proj));
  out.parts.push(`<path d="${out.pathOf(h)}" fill="none" stroke="${ol}" stroke-width="${LINE_W}" stroke-linejoin="round"/>`);
}

function shadeOverlay(out: SvgOut, x0: number, x1: number): string {
  const id = out.id('g');
  out.defs.push(
    `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f(x0)}" y1="0" x2="${f(x1)}" y2="0">` +
      `<stop offset="0" stop-color="#fffaf0" stop-opacity="0.34"/>` +
      `<stop offset="0.27" stop-color="#fffaf0" stop-opacity="0.3"/>` +
      `<stop offset="0.33" stop-color="#fffaf0" stop-opacity="0"/>` +
      `<stop offset="0.6" stop-color="#3b2a4a" stop-opacity="0"/>` +
      `<stop offset="0.68" stop-color="#3b2a4a" stop-opacity="0.2"/>` +
      `<stop offset="1" stop-color="#3b2a4a" stop-opacity="0.3"/>` +
      `</linearGradient>`,
  );
  return `url(#${id})`;
}

function drawLathe(out: SvgOut, p: LathePrim) {
  const [cx, cy] = proj([p.c[0], p.c[1], 0]);
  const rings = p.profile.map(([dz, r]) => ({ y: cy - (p.z + dz) * ZP, rx: Math.max(r * KX, 0.01), ry: Math.max(r * KY, 0.01) }));
  const b = rings[0];
  const t = rings[rings.length - 1];
  const ol = outlineOf(p.color);
  for (const r of rings) {
    out.grow(cx - r.rx, r.y - r.ry);
    out.grow(cx + r.rx, r.y + r.ry);
  }
  let d = `M${f(cx - b.rx)} ${f(b.y)}A${f(b.rx)} ${f(b.ry)} 0 0 0 ${f(cx + b.rx)} ${f(b.y)}`;
  for (let i = 1; i < rings.length; i++) d += `L${f(cx + rings[i].rx)} ${f(rings[i].y)}`;
  d += `A${f(t.rx)} ${f(t.ry)} 0 0 0 ${f(cx - t.rx)} ${f(t.y)}`;
  for (let i = rings.length - 2; i >= 0; i--) d += `L${f(cx - rings[i].rx)} ${f(rings[i].y)}`;
  d += 'Z';
  const maxR = Math.max(...rings.map((r) => r.rx));
  out.parts.push(`<path d="${d}" fill="${p.color}"/>`);
  // Colour bands (stripes, labels) follow the body curvature.
  for (const band of p.bands) {
    const ra = ringAt(p, band.z0);
    const rb = ringAt(p, band.z1);
    const ya = cy - (p.z + band.z0) * ZP;
    const yb = cy - (p.z + band.z1) * ZP;
    const ax = ra * KX, ay = ra * KY, bx = rb * KX, by = rb * KY;
    const bd = `M${f(cx - ax)} ${f(ya)}A${f(ax)} ${f(ay)} 0 0 0 ${f(cx + ax)} ${f(ya)}L${f(cx + bx)} ${f(yb)}A${f(bx)} ${f(by)} 0 0 1 ${f(cx - bx)} ${f(yb)}Z`;
    out.parts.push(`<path d="${bd}" fill="${band.color}"/>`);
  }
  out.parts.push(`<path d="${d}" fill="${shadeOverlay(out, cx - maxR, cx + maxR)}"/>`);
  const h = p.profile[p.profile.length - 1][0];
  drawDecals(out, p.decals, [p.c[0], p.c[1], p.z + h / 2]);
  if (p.top !== 'none') {
    const topFill = p.top === 'open' ? p.innerColor ?? shade(p.color, 0.45) : p.topColor ?? lighten(p.color, 0.18);
    out.parts.push(`<ellipse cx="${f(cx)}" cy="${f(t.y)}" rx="${f(t.rx)}" ry="${f(t.ry)}" fill="${topFill}"/>`);
    if (p.top === 'open' && p.liquid) {
      const clip = out.id('c');
      out.defs.push(`<clipPath id="${clip}"><ellipse cx="${f(cx)}" cy="${f(t.y)}" rx="${f(t.rx)}" ry="${f(t.ry)}"/></clipPath>`);
      const ly = t.y + p.liquid.depth * ZP;
      out.parts.push(
        `<ellipse clip-path="url(#${clip})" cx="${f(cx)}" cy="${f(ly)}" rx="${f(t.rx * 0.94)}" ry="${f(t.ry * 0.94)}" fill="${p.liquid.color}"/>`,
      );
    }
  }
  if (!p.outline) return;
  if (p.top !== 'none') {
    const rimCol = p.top === 'open' ? ol : rgba(ol, 0.5);
    out.parts.push(`<ellipse cx="${f(cx)}" cy="${f(t.y)}" rx="${f(t.rx)}" ry="${f(t.ry)}" fill="none" stroke="${rimCol}" stroke-width="${p.top === 'open' ? LINE_W : 1}"/>`);
  }
  out.parts.push(`<path d="${d}" fill="none" stroke="${ol}" stroke-width="${LINE_W}" stroke-linejoin="round"/>`);
}

function ringAt(p: LathePrim, z: number): number {
  const pr = p.profile;
  if (z <= pr[0][0]) return pr[0][1];
  for (let i = 1; i < pr.length; i++) {
    if (z <= pr[i][0]) {
      const t = (z - pr[i - 1][0]) / (pr[i][0] - pr[i - 1][0] || 1);
      return pr[i - 1][1] + (pr[i][1] - pr[i - 1][1]) * t;
    }
  }
  return pr[pr.length - 1][1];
}

function drawStroke(out: SvgOut, p: StrokePrim) {
  const d = out.pathOf(p.pts.map(proj), false);
  if (p.outline) out.parts.push(`<path d="${d}" fill="none" stroke="${outlineOf(p.color)}" stroke-width="${f(p.width + LINE_W * 2)}" stroke-linejoin="round" stroke-linecap="round"/>`);
  out.parts.push(`<path d="${d}" fill="none" stroke="${p.color}" stroke-width="${f(p.width)}" stroke-linejoin="round" stroke-linecap="round"/>`);
  out.minX -= p.width; out.minY -= p.width; out.maxX += p.width; out.maxY += p.width;
  drawDecals(out, p.decals);
}

function drawBall(out: SvgOut, p: BallPrim) {
  const [x, y] = proj(p.c);
  const r = p.r * KX * 0.78;
  out.grow(x - r, y - r);
  out.grow(x + r, y + r);
  const ol = outlineOf(p.color);
  const id = out.id('r');
  out.defs.push(
    `<radialGradient id="${id}" cx="0.36" cy="0.32" r="0.75">` +
      `<stop offset="0" stop-color="${lighten(p.color, 0.35)}"/>` +
      `<stop offset="0.42" stop-color="${p.color}"/>` +
      `<stop offset="0.5" stop-color="${p.color}"/>` +
      `<stop offset="1" stop-color="${shade(p.color, 0.3)}"/></radialGradient>`,
  );
  out.parts.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="url(#${id})"/>`);
  drawDecals(out, p.decals, p.c);
  if (p.outline) out.parts.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="none" stroke="${ol}" stroke-width="${LINE_W}"/>`);
}

// ---------------------------------------------------------------- public api
export interface RenderedArt {
  svg: string;
  width: number;
  height: number;
  /** Anchor (footprint centre at floor level) in SVG px. */
  anchorX: number;
  anchorY: number;
}

let uidCounter = 0;

export function renderPrims(prims: Prim[], rotation: number, pad = 3): RenderedArt {
  const rotated = prims.map((p) => rotatePrim(p, rotation));
  const layers = [...new Set(rotated.map((p) => p.layer))].sort((a, b) => a - b);
  const ordered: Prim[] = [];
  for (const layer of layers) {
    const items = rotated
      .map((p, i) => ({ p, i }))
      .filter((x) => x.p.layer === layer);
    const order = depthSort(items.map(({ p, i }) => ({ id: String(i), box: primBox(p), ancestors: [] })));
    for (const id of order) ordered.push(rotated[Number(id)]);
  }
  const out = new SvgOut(`a${(uidCounter++).toString(36)}`);
  for (const p of ordered) {
    if (p.kind === 'poly') drawPoly(out, p);
    else if (p.kind === 'lathe') drawLathe(out, p);
    else if (p.kind === 'stroke') drawStroke(out, p);
    else drawBall(out, p);
  }
  if (!isFinite(out.minX)) { out.minX = out.minY = -1; out.maxX = out.maxY = 1; }
  const x0 = Math.floor(out.minX - pad);
  const y0 = Math.floor(out.minY - pad);
  const w = Math.ceil(out.maxX + pad) - x0;
  const h = Math.ceil(out.maxY + pad) - y0;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x0} ${y0} ${w} ${h}">` +
    (out.defs.length ? `<defs>${out.defs.join('')}</defs>` : '') +
    out.parts.join('') +
    `</svg>`;
  return { svg, width: w, height: h, anchorX: -x0, anchorY: -y0 };
}
