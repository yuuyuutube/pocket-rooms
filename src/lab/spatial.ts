/**
 * Lab helpers for collision volumes, placement modes and surfaces (no DOM).
 * Everything edits plain FurnitureDefinition data that the room engine already understands.
 */
import { ENGINE } from '../engine/config';
import { localCollisionBoxes, placementModes } from '../engine/geometry';
import type { FurnitureDefinition, LocalBox, LocalRect, PlacementMode, SurfaceDef } from '../model/types';
import { snapHeight } from './draft';

/** Default stackTags accepted by a new surface (the built-in furniture convention). */
export const DEFAULT_ACCEPTS = ['small', 'appliance', 'soft'];
/** Known stackTags, offered as chips. */
export const STACK_TAGS: Array<{ id: string; name: string }> = [
  { id: 'small', name: '小物' },
  { id: 'appliance', name: '小家電' },
  { id: 'soft', name: '布偶與軟物' },
];

const EPS = 1e-6;
const r6 = (v: number) => Math.round(v * 1e6) / 1e6;

// ---------------------------------------------------------------- collision
/** The definition's volumes as an explicit, editable list. */
export function volumesOf(def: FurnitureDefinition): LocalBox[] {
  return localCollisionBoxes(def).map((b) => ({ ...b }));
}

/** Writes volumes; a single box equal to the default is stored as "no override". */
export function setVolumes(def: FurnitureDefinition, boxes: LocalBox[]): FurnitureDefinition {
  const n = { ...def };
  const whole = boxes.length === 1 && isWhole(def, boxes[0]);
  if (!boxes.length || whole) delete n.collisionVolumes;
  else n.collisionVolumes = boxes.map(clampBox(def));
  return n;
}

function isWhole(def: FurnitureDefinition, b: LocalBox) {
  return Math.abs(b.x0) < EPS && Math.abs(b.y0) < EPS && Math.abs(b.z0) < EPS
    && Math.abs(b.x1 - def.footprint.w) < EPS && Math.abs(b.y1 - def.footprint.d) < EPS && Math.abs(b.z1 - def.height) < EPS;
}

/** Keeps a box inside footprint x height with a minimum size of one sub-grid step. */
export function clampBox(def: FurnitureDefinition) {
  const m = ENGINE.subGrid / 2;
  return (b: LocalBox): LocalBox => {
    const x0 = r6(Math.min(Math.max(0, b.x0), def.footprint.w - m));
    const y0 = r6(Math.min(Math.max(0, b.y0), def.footprint.d - m));
    const z0 = r6(Math.min(Math.max(0, b.z0), def.height - m));
    return {
      x0, y0, z0,
      x1: r6(Math.min(def.footprint.w, Math.max(x0 + m, b.x1))),
      y1: r6(Math.min(def.footprint.d, Math.max(y0 + m, b.y1))),
      z1: r6(Math.min(def.height, Math.max(z0 + m, b.z1))),
    };
  };
}

/** After footprint / height edits: keeps volumes and surfaces inside the new bounds. */
export function fitInside(def: FurnitureDefinition): FurnitureDefinition {
  const n = { ...def };
  if (def.collisionVolumes) n.collisionVolumes = def.collisionVolumes.map(clampBox(def));
  n.surfaces = def.surfaces.map((s) => ({ ...s, rect: clampRect(def, s.rect), z: Math.min(s.z, def.height) }));
  return n;
}

/**
 * "Shelf" collision: a plank under every surface plus a thin back panel, so the space above
 * each shelf stays open (blocks and future characters fit; items are never blocked anyway,
 * the engine ignores an item's own parent).
 */
export function shelfVolumes(def: FurnitureDefinition): LocalBox[] {
  const { w, d } = def.footprint;
  const t = ENGINE.subGrid; // plank / panel thickness
  const out: LocalBox[] = [];
  const levels = [...def.surfaces].filter((s) => s.kind !== 'ground').sort((a, b) => a.z - b.z);
  for (const s of levels) {
    const z1 = s.z;
    const z0 = Math.max(0, z1 - t);
    if (z1 - z0 < EPS) continue;
    out.push({ x0: 0, y0: 0, z0, x1: w, y1: d, z1 });
  }
  // back panel (rotation 0 faces +y, so the back is y = 0) and the two side panels
  out.push({ x0: 0, y0: 0, z0: 0, x1: w, y1: Math.min(t, d), z1: def.height });
  if (w > 2 * t) {
    out.push({ x0: 0, y0: 0, z0: 0, x1: t, y1: d, z1: def.height });
    out.push({ x0: w - t, y0: 0, z0: 0, x1: w, y1: d, z1: def.height });
  }
  return out.map(clampBox(def));
}

/** Table: a top slab at the highest surface plus four corner legs. */
export function tableVolumes(def: FurnitureDefinition): LocalBox[] {
  const { w, d } = def.footprint;
  const top = Math.max(...def.surfaces.map((s) => s.z), def.height);
  const t = ENGINE.subGrid;
  const leg = Math.min(t * 1.5, w / 3, d / 3);
  const z0 = Math.max(0, top - t);
  const boxes: LocalBox[] = [{ x0: 0, y0: 0, z0, x1: w, y1: d, z1: top }];
  if (z0 > EPS) {
    for (const [x, y] of [[0, 0], [w - leg, 0], [0, d - leg], [w - leg, d - leg]]) boxes.push({ x0: x, y0: y, z0: 0, x1: x + leg, y1: y + leg, z1: z0 });
  }
  return boxes.map(clampBox(def));
}

export interface SurfaceProblem { surfaceId: string; kind: 'inside' | 'low' }

/**
 * Surfaces that the item's own volumes mostly enclose (plane inside a solid over at least half
 * of the surface) or cover too closely (less than ¼ unit of free space above). Placed items still work (parents never block their
 * children) but spatial blocks and future characters would be stopped.
 */
export function surfaceProblems(def: FurnitureDefinition): SurfaceProblem[] {
  if (def.collisionType === 'none') return [];
  const boxes = localCollisionBoxes(def);
  const out: SurfaceProblem[] = [];
  for (const s of def.surfaces) {
    if (s.enabled === false) continue;
    // share of the surface covered by boxes matching a test (thin panels at the edges do not count)
    const area = Math.max(EPS, (s.rect.x1 - s.rect.x0) * (s.rect.y1 - s.rect.y0));
    const covered = (test: (b: LocalBox) => boolean) => boxes.filter(test).reduce((sum, b) => {
      const w = Math.min(s.rect.x1, b.x1) - Math.max(s.rect.x0, b.x0);
      const d = Math.min(s.rect.y1, b.y1) - Math.max(s.rect.y0, b.y0);
      return sum + (w > 0 && d > 0 ? w * d : 0);
    }, 0) / area;
    if (covered((b) => s.z > b.z0 + EPS && s.z < b.z1 - EPS) >= 0.5) out.push({ surfaceId: s.id, kind: 'inside' });
    else if (covered((b) => b.z0 >= s.z - EPS && b.z0 < s.z + 0.25 - EPS) >= 0.5) out.push({ surfaceId: s.id, kind: 'low' });
  }
  return out;
}

// ---------------------------------------------------------------- surfaces
export function clampRect(def: FurnitureDefinition, r: LocalRect): LocalRect {
  const m = ENGINE.subGrid / 2;
  const x0 = r6(Math.min(Math.max(0, r.x0), def.footprint.w - m));
  const y0 = r6(Math.min(Math.max(0, r.y0), def.footprint.d - m));
  return { x0, y0, x1: r6(Math.min(def.footprint.w, Math.max(x0 + m, r.x1))), y1: r6(Math.min(def.footprint.d, Math.max(y0 + m, r.y1))) };
}

/** Moves a rect by a local delta without resizing it (stops at the footprint edge). */
export function moveRect(def: FurnitureDefinition, r: LocalRect, dx: number, dy: number): LocalRect {
  const w = r.x1 - r.x0, d = r.y1 - r.y0;
  const x0 = r6(Math.min(Math.max(0, r.x0 + dx), def.footprint.w - w));
  const y0 = r6(Math.min(Math.max(0, r.y0 + dy), def.footprint.d - d));
  return { x0, y0, x1: r6(x0 + w), y1: r6(y0 + d) };
}

export function nextSurfaceId(def: FurnitureDefinition): string {
  if (!def.surfaces.some((s) => s.id === 'top')) return 'top';
  for (let i = 2; ; i++) if (!def.surfaces.some((s) => s.id === `s${i}`)) return `s${i}`;
}

/** A new surface: the whole footprint (slightly inset) at the given height. */
export function newSurface(def: FurnitureDefinition, z = def.height): SurfaceDef {
  const inset = (n: number) => (n > 0.5 ? 0.0625 : 0);
  const { w, d } = def.footprint;
  const n = def.surfaces.length + 1;
  return {
    id: nextSurfaceId(def), name: n === 1 ? '頂面' : `第 ${n} 層`,
    rect: { x0: inset(w), y0: inset(d), x1: r6(w - inset(w)), y1: r6(d - inset(d)) }, z: snapHeight(Math.min(z, def.height), 1 / 16), accepts: [...DEFAULT_ACCEPTS],
  };
}

export function updateSurface(def: FurnitureDefinition, id: string, fn: (s: SurfaceDef) => SurfaceDef): FurnitureDefinition {
  return { ...def, surfaces: def.surfaces.map((s) => (s.id === id ? fn(s) : s)) };
}

/** Keeps the reserved walkable surfaces in step with the surfaces when the item is standable. */
export function syncWalkable(def: FurnitureDefinition): FurnitureDefinition {
  if (!def.standable) return def;
  return { ...def, walkableSurfaces: def.surfaces.filter((s) => s.enabled !== false).map((s) => ({ id: s.id, rect: { ...s.rect }, z: s.z })) };
}

// ---------------------------------------------------------------- placement
export type PlacementKind = 'floor' | 'wall' | 'rug';

/** Switches the base placement type and keeps the related fields consistent. */
export function setPlacementType(def: FurnitureDefinition, t: PlacementKind): FurnitureDefinition {
  if (def.placementType === t) return def;
  const n: FurnitureDefinition = { ...def, placementType: t };
  delete n.placementModes;
  if (t === 'wall') {
    n.wallElevation = def.wallElevation ?? 1.25;
    n.collisionType = def.collisionType === 'rug' ? 'solid' : def.collisionType;
    n.availableRotations = def.availableRotations.filter((r) => r < 2);
    if (!n.availableRotations.length) n.availableRotations = [0];
    n.shadow = false;
  } else {
    delete n.wallElevation;
    if (def.placementType === 'wall') delete n.shadow;
  }
  if (t === 'rug') { n.collisionType = 'rug'; n.stackTags = []; }
  else if (def.collisionType === 'rug') n.collisionType = 'solid';
  return n;
}

/** Explicit modes for floor items (ground / surface / spatial combine freely). */
export function setModes(def: FurnitureDefinition, modes: PlacementMode[]): FurnitureDefinition {
  const n = { ...def };
  const order: PlacementMode[] = ['ground', 'surface', 'spatial'];
  const list = order.filter((m) => modes.includes(m));
  n.placementModes = list.length ? list : ['ground'];
  if (list.includes('surface') && !n.stackTags.length) n.stackTags = ['small'];
  return n;
}

export const modesOf = placementModes;
