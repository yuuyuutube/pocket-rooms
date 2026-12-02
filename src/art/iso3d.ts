/**
 * Procedural isometric art toolkit.
 *
 * Built-in furniture is authored as a small set of 3D primitives in the definition's
 * local frame (rotation 0, footprint centred on the origin, +y = front, z = up).
 * The renderer rotates the primitives, depth sorts them and emits a toon shaded SVG.
 * Because the art is 3D-described, every rotation is a correct new view instead of a
 * flipped / rotated bitmap. Flat colour regions carry volume; silhouettes and
 * decorative decals have no contour ink. The engine only sees the resulting SVG.
 */
import { ENGINE, HALF_H, HALF_W } from '../engine/config';
import { rotateVec } from '../engine/geometry';
import { depthSort } from '../engine/depthSort';
import { lighten, shade } from './color';
import { orderSurfaces, splitSurface, type PaintSurface } from './surfaceOrder';

export type P3 = [number, number, number];
export type P2 = [number, number];

const ZP = ENGINE.zPx;
const KX = HALF_W * Math.SQRT2; // screen half-width of a unit circle
const KY = HALF_H * Math.SQRT2; // screen half-height of a unit circle
const VIEW: P3 = [1, 1, 1];
const LIGHT: P3 = norm([-0.35, 0.75, 1.15]);
const B_LEFT = dot([0, 1, 0], LIGHT);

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
  /** Higher layers always draw after lower ones (escape hatch for tricky overlaps). */
  layer: number;
  /** Whole-primitive opacity (translucent materials). Composited as one layer, so faces never seam. */
  opacity?: number;
}

export interface PolyPrim extends BasePrim {
  kind: 'poly';
  verts: P3[];
  faces: number[][];
  color: string;
  topColor?: string;
  /** Per-face colour overrides keyed by face index. */
  faceColors?: Record<number, string>;
  /** Curved paint boundaries are cut across faces, avoiding a stepped terminator. */
  rounded?: { center: P3; radii: P3 };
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
  /** @deprecated Kept for older model authors; contour ink is never rendered. */
  outline?: boolean;
  decals?: Decal[];
  layer?: number;
  top?: string;
  faces?: Record<number, string>;
  opacity?: number;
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

/** Three paint values, deliberately independent of polygon tessellation. */
export function tone(color: string, n: P3, top?: string): string {
  if (n[2] > 0.7) return top ?? lighten(color, 0.13);
  return dot(n, LIGHT) >= B_LEFT * 0.7 ? color : shade(color, 0.22);
}

// ---------------------------------------------------------------- builders
function base(o: Opts | undefined): BasePrim {
  const b: BasePrim = { decals: o?.decals ?? [], layer: o?.layer ?? 0 };
  if (o?.opacity !== undefined && o.opacity < 1) b.opacity = Math.max(0, o.opacity);
  return b;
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
export function flat(pts: P3[], color: string, o?: Opts): PolyPrim {
  const n = pts.length;
  const faces = [pts.map((_, i) => i), pts.map((_, i) => n - 1 - i)];
  const p: PolyPrim = { kind: 'poly', verts: pts, faces, color, ...base(o) };
  (p as PolyPrim & { flat: true }).flat = true;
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
  const p = flat(pts, color, o);
  // A broad leaf half replaces the ink vein and stays legible at inventory size.
  p.decals.push({ pts: [b, ...pts.slice(1, seg + 1)], fill: lighten(color, 0.16), normal: [0, 0, 0] });
  return p;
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

/** Actual curved surface for jointed organic models, rather than a flat ball sprite. */
export function ellipsoid(c: P3, radii: P3, color: string, o?: Opts): PolyPrim {
  const segments = 20, rings = 10;
  const verts: P3[] = [[c[0], c[1], c[2] - radii[2]]];
  for (let j = 1; j < rings; j++) {
    const latitude = -Math.PI / 2 + j * Math.PI / rings;
    for (let i = 0; i < segments; i++) {
      const a = i * Math.PI * 2 / segments;
      verts.push([c[0] + radii[0] * Math.cos(latitude) * Math.cos(a), c[1] + radii[1] * Math.cos(latitude) * Math.sin(a), c[2] + radii[2] * Math.sin(latitude)]);
    }
  }
  const top = verts.length;
  verts.push([c[0], c[1], c[2] + radii[2]]);
  const faces: number[][] = [];
  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    faces.push([0, 1 + next, 1 + i]);
    for (let j = 0; j < rings - 2; j++) {
      const a = 1 + j * segments, b = a + segments;
      faces.push([a + i, a + next, b + next, b + i]);
    }
    const last = 1 + (rings - 2) * segments;
    faces.push([last + i, last + next, top]);
  }
  return { kind: 'poly', verts, faces, color, rounded: { center: c, radii }, ...base(o) };
}

/** Filled motifs follow the front of an ellipsoid; no detached flat face sticker. */
export function curvedFront(c: P3, radii: P3, cx: number, cz: number, rx: number, rz: number, fill: string): Decal[] {
  const at = (x: number, z: number): P3 => {
    const q = ((x - c[0]) / radii[0]) ** 2 + ((z - c[2]) / radii[2]) ** 2;
    return [x, c[1] + radii[1] * Math.sqrt(Math.max(0, 1 - q)) + 0.008, z];
  };
  const center = at(cx, cz);
  return Array.from({ length: 16 }, (_, i) => {
    const a = i * Math.PI / 8, b = (i + 1) * Math.PI / 8;
    return { pts: [center, at(cx + Math.cos(a) * rx, cz + Math.sin(a) * rz), at(cx + Math.cos(b) * rx, cz + Math.sin(b) * rz)], fill, normal: [0, 1, 0] as P3 };
  });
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
    if (p.kind === 'poly') return { ...p, verts: p.verts.map(sp), rounded: p.rounded ? { center: sp(p.rounded.center), radii: sp(p.rounded.radii) } : undefined, decals };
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
  if (p.kind === 'poly') return { ...p, verts: p.verts.map((v) => rotP(v, r)), rounded: p.rounded ? { center: rotP(p.rounded.center, r), radii: r % 2 ? [p.rounded.radii[1], p.rounded.radii[0], p.rounded.radii[2]] : p.rounded.radii } : undefined, decals };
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
    if (!d.open && (!d.fill || d.fill === 'none')) continue;
    const p2 = d.pts.map(proj);
    const path = out.pathOf(p2, !d.open);
    const fill = d.fill ? (d.tone ? tone(d.fill, n) : d.fill) : 'none';
    const stroke = d.open && d.stroke ? ` stroke="${d.stroke}" stroke-width="${f(d.width ?? 1)}" stroke-linejoin="round" stroke-linecap="round"` : '';
    const op = d.opacity !== undefined ? ` opacity="${f(d.opacity)}"` : '';
    out.parts.push(`<path d="${path}" fill="${d.open ? 'none' : fill}"${stroke}${op}/>`);
  }
}

function drawPoly(out: SvgOut, p: PolyPrim) {
  const c = centroid(p.verts);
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
  for (const { i, n } of vis) {
    const pts = p.faces[i].map((k) => proj(p.verts[k]));
    const fill = p.faceColors?.[i] ?? tone(p.color, n, p.topColor);
    out.parts.push(`<path d="${out.pathOf(pts)}" fill="${fill}" stroke="${fill}" stroke-width="0.6" stroke-linejoin="round"/>`);
  }
  drawDecals(out, p.decals, c, (p as { flat?: boolean }).flat === true);
}

function drawJoinedPolys(out: SvgOut, prims: PolyPrim[]) {
  const surfaces: PaintSurface[] = [];
  for (const p of prims) {
    const center = centroid(p.verts);
    for (let i = 0; i < p.faces.length; i++) {
      const points = p.faces[i].map((k) => p.verts[k]);
      let n = newell(points);
      if (dot(n, sub(centroid(points), center)) < 0) n = [-n[0], -n[1], -n[2]];
      if (dot(n, VIEW) <= 1e-3) continue;
      if (p.rounded) {
        const { center: c, radii } = p.rounded;
        const top = splitSurface({ points, fill: p.color }, [0, 0, 1], c[2] + radii[2] * 0.55);
        if (top.front) surfaces.push({ ...top.front, fill: lighten(p.color, 0.13) });
        if (top.back) {
          const shadeNormal: P3 = [-0.65, 0.75, 0.2];
          const sides = splitSurface(top.back, shadeNormal, dot(shadeNormal, c) - Math.max(radii[0], radii[1]) * 0.12);
          if (sides.front) surfaces.push(sides.front);
          if (sides.back) surfaces.push({ ...sides.back, fill: shade(p.color, 0.22) });
        }
      } else surfaces.push({ points, fill: p.faceColors?.[i] ?? tone(p.color, n, p.topColor) });
    }
    for (const decal of p.decals) {
      if (!decal.fill || decal.fill === 'none' || decal.pts.length < 3) continue;
      let n = decal.normal ?? newell(decal.pts);
      if (!decal.normal && dot(n, sub(centroid(decal.pts), center)) < 0) n = [-n[0], -n[1], -n[2]];
      if ((n[0] || n[1] || n[2]) && dot(n, VIEW) <= 0.02) continue;
      surfaces.push({ points: decal.pts, fill: decal.tone ? tone(decal.fill, n) : decal.fill, opacity: decal.opacity });
    }
  }
  // Merge adjacent fragments and bridge fractional-pixel rasterisation seams.
  // Keep this much narrower than ordinary poly seams: a broad stroke can leak
  // hidden fragments over the actual furniture joint after BSP splitting.
  let paint = '', opacity: number | undefined, paths: string[] = [];
  const flush = () => {
    if (!paths.length) return;
    const op = opacity === undefined ? '' : ` opacity="${f(opacity)}"`;
    const seam = opacity === undefined ? ` stroke="${paint}" stroke-width="0.2" stroke-linejoin="round"` : '';
    out.parts.push(`<path d="${paths.join('')}" fill="${paint}"${seam}${op}/>`);
    paths = [];
  };
  for (const surface of orderSurfaces(surfaces)) {
    if (surface.fill !== paint || surface.opacity !== opacity) flush();
    paint = surface.fill; opacity = surface.opacity;
    const points = surface.points.map(proj);
    const area = points.reduce((sum, a, i) => {
      const b = points[(i + 1) % points.length];
      return sum + a[0] * b[1] - b[0] * a[1];
    }, 0);
    // Extruding in XZ reverses winding relative to XY. Without normalising it,
    // overlapping coplanar parts cancel in SVG's non-zero fill and leave holes.
    if (area < 0) points.reverse();
    paths.push(out.pathOf(points));
  }
  flush();
}

function drawLathe(out: SvgOut, p: LathePrim) {
  const [cx, cy] = proj([p.c[0], p.c[1], 0]);
  const rings = p.profile.map(([dz, r]) => ({ y: cy - (p.z + dz) * ZP, rx: Math.max(r * KX, 0.01), ry: Math.max(r * KY, 0.01) }));
  const b = rings[0];
  const t = rings[rings.length - 1];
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
  // Two clipped paint regions, shared by the body and its coloured bands.
  const bodyClip = out.id('body');
  out.defs.push(`<clipPath id="${bodyClip}"><path d="${d}"/></clipPath>`);
  const topY = Math.min(...rings.map((r) => r.y - r.ry));
  const bottomY = Math.max(...rings.map((r) => r.y + r.ry));
  out.parts.push(`<g clip-path="url(#${bodyClip})"><rect x="${f(cx - maxR)}" y="${f(topY)}" width="${f(maxR * 0.48)}" height="${f(bottomY - topY)}" fill="#fffaf0" opacity="0.15"/><rect x="${f(cx + maxR * 0.42)}" y="${f(topY)}" width="${f(maxR)}" height="${f(bottomY - topY)}" fill="#302844" opacity="0.18"/></g>`);
  const h = p.profile[p.profile.length - 1][0];
  drawDecals(out, p.decals, [p.c[0], p.c[1], p.z + h / 2]);
  if (p.top !== 'none') {
    const topFill = p.topColor ?? lighten(p.color, 0.18);
    out.parts.push(`<ellipse cx="${f(cx)}" cy="${f(t.y)}" rx="${f(t.rx)}" ry="${f(t.ry)}" fill="${topFill}"/>`);
    if (p.top === 'open') {
      // The lip has real material thickness, expressed as nested filled shapes.
      out.parts.push(`<ellipse cx="${f(cx)}" cy="${f(t.y)}" rx="${f(t.rx * 0.84)}" ry="${f(t.ry * 0.84)}" fill="${p.innerColor ?? shade(p.color, 0.45)}"/>`);
    }
    if (p.top === 'open' && p.liquid) {
      const clip = out.id('c');
      out.defs.push(`<clipPath id="${clip}"><ellipse cx="${f(cx)}" cy="${f(t.y)}" rx="${f(t.rx * 0.84)}" ry="${f(t.ry * 0.84)}"/></clipPath>`);
      const ly = t.y + p.liquid.depth * ZP;
      out.parts.push(
        `<ellipse clip-path="url(#${clip})" cx="${f(cx)}" cy="${f(ly)}" rx="${f(t.rx * 0.82)}" ry="${f(t.ry * 0.82)}" fill="${p.liquid.color}"/>`,
      );
    }
  }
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
  out.parts.push(`<path d="${d}" fill="none" stroke="${p.color}" stroke-width="${f(p.width)}" stroke-linejoin="round" stroke-linecap="round"/>`);
  for (const point of p.pts) {
    const [x, y] = proj(point);
    out.grow(x - p.width / 2, y - p.width / 2);
    out.grow(x + p.width / 2, y + p.width / 2);
  }
  drawDecals(out, p.decals);
}

function drawBall(out: SvgOut, p: BallPrim) {
  const [x, y] = proj(p.c);
  const r = p.r * KX * 0.78;
  out.grow(x - r, y - r);
  out.grow(x + r, y + r);
  out.parts.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${p.color}"/>`);
  // A crescent of shadow and one small highlight, both solid shapes.
  const crescent = `M${f(x)} ${f(y-r)}A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y+r)}C${f(x+r*0.84)} ${f(y+r*0.42)} ${f(x+r*0.66)} ${f(y-r*0.6)} ${f(x)} ${f(y-r)}Z`;
  out.parts.push(`<path d="${crescent}" fill="${shade(p.color, 0.2)}"/><ellipse cx="${f(x-r*0.3)}" cy="${f(y-r*0.37)}" rx="${f(r*0.32)}" ry="${f(r*0.22)}" fill="${lighten(p.color, 0.2)}"/>`);
  drawDecals(out, p.decals, p.c);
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

export function renderPrims(prims: Prim[], rotation: number, pad = 3, joinedSurfaces = false): RenderedArt {
  const rotated = prims.map((p) => rotatePrim(p, rotation));
  const joined = joinedSurfaces && rotated.every((p) => p.kind === 'poly' && p.decals.every((d) => !d.open));
  const layers = [...new Set(rotated.map((p) => p.layer))].sort((a, b) => a - b);
  const ordered: Prim[] = [];
  for (const layer of layers) {
    const items = rotated
      .map((p, i) => ({ p, i }))
      .filter((x) => x.p.layer === layer);
    if (joined) {
      ordered.push(...items.map(({ p }) => p));
      continue;
    }
    const order = depthSort(items.map(({ p, i }) => ({ id: String(i), box: primBox(p), ancestors: [] })));
    for (const id of order) ordered.push(rotated[Number(id)]);
  }
  const out = new SvgOut(`a${(uidCounter++).toString(36)}`);
  if (joined) for (const layer of layers) drawJoinedPolys(out, ordered.filter((p) => p.layer === layer) as PolyPrim[]);
  else for (const p of ordered) {
    const start = out.parts.length;
    if (p.kind === 'poly') drawPoly(out, p);
    else if (p.kind === 'lathe') drawLathe(out, p);
    else if (p.kind === 'stroke') drawStroke(out, p);
    else drawBall(out, p);
    if (p.opacity !== undefined && p.opacity < 1) {
      const seg = out.parts.splice(start);
      out.parts.push(`<g opacity="${f(p.opacity)}">${seg.join('')}</g>`);
    }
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
