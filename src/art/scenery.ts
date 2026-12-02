/**
 * Exterior scenery models: snowy pines, shrubs, cottages and street lamps.
 *
 * They are built from the same iso3d primitives as furniture, so they share the room's
 * projection, the three-value toon lighting and the no-outline look. Each model is rendered
 * once per palette and cached as paint ops for the exterior canvas.
 */
import { box, ellipsoid, frontRect, ngon, prism, prismX, proj, renderPrims, sideRect, type Decal, type P3, type Prim } from './iso3d';
import { mix } from './color';
import { rotateVec } from '../engine/geometry';
import { compileSvg, type PaintableArt } from './svgPaint';

export interface SceneryPalette {
  pine: string;
  snow: string;
  trunk: string;
  wall: string;
  roof: string;
  trim: string;
  door: string;
  window: string;
  iron: string;
  ribbon: string;
}

export type SceneryKind = 'pine' | 'slim-pine' | 'small-pine' | 'shrub' | 'cottage' | 'townhouse' | 'cottage-side' | 'lamp';

export interface SceneryModel {
  prims: Prim[];
  /** Footprint radius in tiles, for the ground shadow and spacing. */
  radius: number;
  /** Local points that glow at night (lit windows, lanterns). */
  glows: P3[];
  rotation?: number;
}

// ---------------------------------------------------------------- trees
/** A pine of stacked cones. Snow rests on the top of every tier and drips over the green rim. */
function pine(p: SceneryPalette, h: number, r: number, tiers: number): SceneryModel {
  const prims: Prim[] = [box(-0.07, -0.07, 0, 0.07, 0.07, 0.42, p.trunk)];
  const base = 0.28, canopy = h - base;
  const step = canopy / (tiers + 1), th = step * 2, taper = 0.02;
  for (let i = 0; i < tiers; i++) {
    const zb = base + i * step, ri = r * (1 - i * (0.55 / tiers)), top = i === tiers - 1;
    const rot = i * 0.4;
    prims.push(prism(ngon(0, 0, ri, 12, rot), zb, zb + th, p.pine, { taper }));
    // radius of the cone at fraction t of its height
    const at = (t: number) => ri * (1 - t * (1 - taper));
    const lift = 0.02;
    // the next tier starts at t = 0.5: a thin collar of snow shows just under its rim
    const t0 = top ? 0.64 : 0.36, t1 = top ? 1 : 0.56;
    prims.push(prism(ngon(0, 0, at(t0) + lift, 12, rot), zb + th * t0, zb + th * t1 + lift, p.snow, { taper: (at(t1) + lift * 0.5) / (at(t0) + lift) }));
    // a few soft clumps resting on the lit shoulder, so the snow is not a perfect ring
    if (!top) for (const [a, k] of [[1.25, 1], [2.3, 0.8]] as const) {
      const ang = a + i * 0.7, rr = at(0.3);
      const cx = Math.cos(ang) * rr, cy = Math.sin(ang) * rr, cz = zb + th * 0.3;
      prims.push(prism(ngon(cx, cy, ri * 0.2 * k, 8), cz - ri * 0.04, cz + ri * 0.06, p.snow, { taper: 0.55 }));
    }
  }
  return { prims, radius: r * 0.85, glows: [] };
}

function shrub(p: SceneryPalette): SceneryModel {
  return {
    prims: [
      ellipsoid([-0.18, 0.05, 0.22], [0.3, 0.28, 0.24], p.pine),
      ellipsoid([0.2, -0.04, 0.2], [0.26, 0.26, 0.21], p.pine),
      ellipsoid([0.02, 0.02, 0.36], [0.3, 0.28, 0.24], p.pine),
      ellipsoid([0.0, 0.0, 0.5], [0.24, 0.22, 0.11], p.snow),
      ellipsoid([-0.22, 0.06, 0.38], [0.15, 0.14, 0.07], p.snow),
    ],
    radius: 0.45,
    glows: [],
  };
}

// ---------------------------------------------------------------- houses
const off = 0.012;

function windowFront(x0: number, z0: number, x1: number, z1: number, y: number, p: SceneryPalette): Decal[] {
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, bar = 0.022;
  return [
    { pts: frontRect(x0 - 0.04, z0 - 0.04, x1 + 0.04, z1 + 0.04, y + off), fill: p.trim, tone: true, normal: [0, 1, 0] },
    { pts: frontRect(x0, z0, x1, z1, y + off * 2), fill: p.window, normal: [0, 1, 0] },
    { pts: frontRect(mx - bar, z0, mx + bar, z1, y + off * 3), fill: p.trim, normal: [0, 1, 0] },
    { pts: frontRect(x0, mz - bar, x1, mz + bar, y + off * 3), fill: p.trim, normal: [0, 1, 0] },
  ];
}

function windowSide(y0: number, z0: number, y1: number, z1: number, x: number, p: SceneryPalette): Decal[] {
  const my = (y0 + y1) / 2, mz = (z0 + z1) / 2, bar = 0.022;
  return [
    { pts: sideRect(y0 - 0.04, z0 - 0.04, y1 + 0.04, z1 + 0.04, x + off), fill: p.trim, tone: true, normal: [1, 0, 0] },
    { pts: sideRect(y0, z0, y1, z1, x + off * 2), fill: p.window, normal: [1, 0, 0] },
    { pts: sideRect(my - bar, z0, my + bar, z1, x + off * 3), fill: p.trim, normal: [1, 0, 0] },
    { pts: sideRect(y0, mz - bar, y1, mz + bar, x + off * 3), fill: p.trim, normal: [1, 0, 0] },
  ];
}

/**
 * A gabled house, ridge along x: the long roof slope faces the viewer's left (+y),
 * the gable end faces right (+x). Snow covers the upper roof and leaves the eaves in roof colour.
 */
function house(p: SceneryPalette, W: number, D: number, Hw: number, Rh: number, storeys: number): SceneryModel {
  const ov = 0.13, t = 0.08, s = 0.1;
  const zTop = Hw + Rh;
  const zEave = Hw - ov * Rh / (D / 2);
  const ye = D / 2 + ov, xe = W / 2 + ov;
  const prims: Prim[] = [];
  const front: Decal[] = [], side: Decal[] = [];
  // door on the long (front) wall, off centre, with a small wreath
  const dx0 = W * 0.08, dx1 = dx0 + 0.32;
  front.push(
    { pts: frontRect(dx0 - 0.04, 0, dx1 + 0.04, 0.66, D / 2 + off), fill: p.trim, tone: true, normal: [0, 1, 0] },
    { pts: frontRect(dx0, 0, dx1, 0.62, D / 2 + off * 2), fill: p.door, tone: true, normal: [0, 1, 0] },
  );
  const wc: P3 = [(dx0 + dx1) / 2, D / 2 + off * 3, 0.46];
  front.push({ pts: Array.from({ length: 12 }, (_, i): P3 => [wc[0] + Math.cos(i * Math.PI / 6) * 0.075, wc[1], wc[2] + Math.sin(i * Math.PI / 6) * 0.075]), fill: p.pine, normal: [0, 1, 0] });
  front.push({ pts: frontRect(wc[0] - 0.025, wc[2] - 0.09, wc[0] + 0.025, wc[2] - 0.04, wc[1] + off), fill: p.ribbon, normal: [0, 1, 0] });
  const glows: P3[] = [];
  // ground floor window left of the door, gable window on the side
  front.push(...windowFront(-W / 2 + 0.16, 0.3, -W / 2 + 0.5, 0.64, D / 2, p));
  glows.push([-W / 2 + 0.33, D / 2, 0.47]);
  side.push(...windowSide(-0.17, 0.3, 0.17, 0.64, W / 2, p));
  glows.push([W / 2, 0, 0.47]);
  if (storeys > 1) {
    front.push(...windowFront(-W / 2 + 0.16, 1.05, -W / 2 + 0.5, 1.39, D / 2, p), ...windowFront(dx0, 1.05, dx1, 1.39, D / 2, p));
    side.push(...windowSide(-0.17, 1.05, 0.17, 1.39, W / 2, p));
    glows.push([0, D / 2, 1.22]);
  }
  prims.push(box(-W / 2, -D / 2, 0, W / 2, D / 2, Hw, p.wall, { decals: [...front, ...side] }));
  // gable wall with a round attic window
  const gz = Hw + Rh * 0.34, gr = Math.min(0.09, Rh * 0.16);
  const attic: Decal = { pts: Array.from({ length: 12 }, (_, i): P3 => [W / 2 + off, Math.cos(i * Math.PI / 6) * gr, gz + Math.sin(i * Math.PI / 6) * gr]), fill: p.window, normal: [1, 0, 0] };
  prims.push(prismX([[-D / 2, Hw], [D / 2, Hw], [0, zTop - 0.02]], -W / 2, W / 2, p.wall, { decals: [attic] }));
  // roof slabs, then snow on their upper part
  const f = 0.7, yS = ye * f, zS = zTop - f * (zTop - zEave);
  for (const k of [1, -1]) {
    prims.push(prismX([[0, zTop], [k * ye, zEave], [k * ye, zEave + t], [0, zTop + t]], -xe, xe, p.roof));
    prims.push(prismX([[0, zTop + t], [k * yS, zS + t], [k * yS, zS + t + s], [0, zTop + t + s]], -xe - 0.02, xe + 0.02, p.snow));
  }
  // drips along the front snow edge
  for (let i = 0; i < 4; i++) {
    const x = -xe + 0.2 + i * (2 * xe - 0.4) / 3 + (i % 2 ? 0.05 : -0.03);
    prims.push(ellipsoid([x, yS + 0.02, zS + t + s * 0.35], [0.1, 0.05, 0.065], p.snow));
  }
  // chimney on the back slope, rising above the ridge
  const cx0 = W * 0.16, cy0 = -D * 0.34;
  prims.push(box(cx0, cy0, Hw + Rh * 0.2, cx0 + 0.24, cy0 + 0.24, zTop + 0.36, mix(p.roof, p.wall, 0.4)));
  prims.push(box(cx0 - 0.03, cy0 - 0.03, zTop + 0.36, cx0 + 0.27, cy0 + 0.27, zTop + 0.43, p.snow));
  // snow drifts against the walls
  prims.push(
    prism(ngon(W / 2, D / 2, 0.26, 12), 0, 0.12, p.snow, { taper: 0.55 }),
    prism(ngon(-W / 2 + 0.05, D / 2, 0.2, 12), 0, 0.09, p.snow, { taper: 0.55 }),
  );
  return { prims, radius: Math.max(W, D) * 0.72, glows };
}

// ---------------------------------------------------------------- lamps
function lamp(p: SceneryPalette): SceneryModel {
  const lantern = box(-0.1, -0.1, 1.42, 0.1, 0.1, 1.7, p.window, { faces: { 0: p.iron, 1: p.iron, 2: p.window, 3: p.window, 4: p.window, 5: p.window } });
  return {
    prims: [
      prism(ngon(0, 0, 0.12, 8), 0, 0.1, p.iron, { taper: 0.7 }),
      box(-0.032, -0.032, 0.08, 0.032, 0.032, 1.42, p.iron),
      box(-0.045, -0.045, 1.08, 0.045, 0.045, 1.17, p.ribbon),
      lantern,
      prism(ngon(0, 0, 0.17, 4, Math.PI / 4), 1.7, 1.86, p.iron, { taper: 0.12 }),
      prism(ngon(0, 0, 0.13, 4, Math.PI / 4), 1.79, 1.9, p.snow, { taper: 0.2 }),
    ],
    radius: 0.18,
    glows: [[0, 0, 1.56]],
  };
}

export function sceneryModel(kind: SceneryKind, p: SceneryPalette): SceneryModel {
  switch (kind) {
    case 'pine': return pine(p, 2.5, 0.72, 4);
    case 'slim-pine': return pine(p, 2.9, 0.55, 5);
    case 'small-pine': return pine(p, 1.6, 0.52, 3);
    case 'shrub': return shrub(p);
    case 'cottage': return house(p, 1.7, 1.3, 1.0, 0.72, 1);
    case 'cottage-side': return { ...house(p, 1.6, 1.25, 1.0, 0.52, 1), rotation: 1 }; // low roof: its snow reads as a lit top
    case 'townhouse': return house(p, 1.25, 1.15, 1.75, 0.62, 2);
    case 'lamp': return lamp(p);
  }
}

// ---------------------------------------------------------------- rendering
export interface SceneryArt extends PaintableArt {
  radius: number;
  /** Glow points in art px (relative to the ground point). */
  glows: Array<[number, number]>;
}

const cache = new Map<string, SceneryArt>();

export function sceneryArt(kind: SceneryKind, p: SceneryPalette): SceneryArt {
  const key = kind + JSON.stringify(p);
  let art = cache.get(key);
  if (!art) {
    const m = sceneryModel(kind, p);
    const rot = m.rotation ?? 0;
    const r = renderPrims(m.prims, rot, 2, true);
    const turn = (q: P3): P3 => [...rotateVec(q[0], q[1], rot), q[2]];
    art = {
      ops: compileSvg(r.svg),
      left: -r.anchorX, top: -r.anchorY, right: r.width - r.anchorX, bottom: r.height - r.anchorY,
      radius: m.radius,
      glows: m.glows.map((g) => proj(turn(g))),
    };
    if (cache.size > 400) cache.clear();
    cache.set(key, art);
  }
  return art;
}
