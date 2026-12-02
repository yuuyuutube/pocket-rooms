import type { FurnitureDefinition, LocalBox, LocalRect, PlacementMode, Rotation, SurfaceDef } from '../model/types';
import { EPS } from './config';
import type { WallSide } from './iso';

export interface AABB { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }

/**
 * Rotation convention: one step maps a local direction (x, y) -> (y, -x).
 * Rotation 0 faces +y (screen lower-left), 1 faces +x (screen lower-right),
 * 2 faces -y and 3 faces -x (backs toward the viewer).
 */
export function rotateVec(x: number, y: number, r: number): [number, number] {
  switch (((r % 4) + 4) % 4) {
    case 1: return [y, -x];
    case 2: return [-x, -y];
    case 3: return [-y, x];
    default: return [x, y];
  }
}

export function rotatedSize(w: number, d: number, r: number): { w: number; d: number } {
  return r % 2 === 1 ? { w: d, d: w } : { w, d };
}

/** Maps a point of the un-rotated footprint frame [0,w]x[0,d] into the rotated footprint frame. */
export function rotateLocalPoint(px: number, py: number, w: number, d: number, r: number): { x: number; y: number } {
  const [qx, qy] = rotateVec(px - w / 2, py - d / 2, r);
  const s = rotatedSize(w, d, r);
  return { x: qx + s.w / 2, y: qy + s.d / 2 };
}

/** Inverse of rotateLocalPoint. */
export function unrotateLocalPoint(px: number, py: number, w: number, d: number, r: number): { x: number; y: number } {
  const s = rotatedSize(w, d, r);
  const [qx, qy] = rotateVec(px - s.w / 2, py - s.d / 2, (4 - (r % 4)) % 4);
  return { x: qx + w / 2, y: qy + d / 2 };
}

export function rotateLocalRect(rect: LocalRect, w: number, d: number, r: number): LocalRect {
  const a = rotateLocalPoint(rect.x0, rect.y0, w, d, r);
  const b = rotateLocalPoint(rect.x1, rect.y1, w, d, r);
  return { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
}

export function overlap1(a0: number, a1: number, b0: number, b1: number): boolean {
  return a0 < b1 - EPS && b0 < a1 - EPS;
}

export function overlapXY(a: AABB, b: AABB): boolean {
  return overlap1(a.x0, a.x1, b.x0, b.x1) && overlap1(a.y0, a.y1, b.y0, b.y1);
}

export function overlap3(a: AABB, b: AABB): boolean {
  return overlapXY(a, b) && overlap1(a.z0, a.z1, b.z0, b.z1);
}

export function containsRect(outer: LocalRect, inner: AABB): boolean {
  return inner.x0 >= outer.x0 - EPS && inner.y0 >= outer.y0 - EPS && inner.x1 <= outer.x1 + EPS && inner.y1 <= outer.y1 + EPS;
}

/** Nearest rotation available on a definition (keeps art perspective honest). */
export function nearestRotation(def: FurnitureDefinition, r: number): Rotation {
  const want = (((r % 4) + 4) % 4) as Rotation;
  if (def.availableRotations.includes(want)) return want;
  for (const step of [1, 3, 2]) {
    const c = ((want + step) % 4) as Rotation;
    if (def.availableRotations.includes(c)) return c;
  }
  return 0;
}

export function wallSideOfRotation(r: number): WallSide {
  return r % 2 === 1 ? 'left' : 'right';
}

export function isFlatWallItem(def: FurnitureDefinition): boolean {
  return def.placementType === 'wall' && def.footprint.d <= 0.15;
}

export function surfaceById(def: FurnitureDefinition, id: string | undefined): SurfaceDef | undefined {
  return def.surfaces.find((s) => s.id === id);
}

export function isWholeFootprint(w: number, d: number): boolean {
  return Number.isInteger(w) && Number.isInteger(d);
}

export function acceptsTags(surface: { accepts: string[] }, tags: string[]): boolean {
  return tags.some((t) => surface.accepts.includes(t));
}

/** Placement modes of a definition (explicit, or derived from the legacy placementType). */
export function placementModes(def: FurnitureDefinition): PlacementMode[] {
  if (def.placementModes?.length) return def.placementModes;
  if (def.placementType === 'wall') return ['wall'];
  if (def.placementType === 'rug') return ['ground'];
  return def.stackTags.length ? ['ground', 'surface'] : ['ground'];
}

/** Spatial items keep their own z and are never parented. */
export function isSpatial(def: FurnitureDefinition): boolean {
  return placementModes(def).includes('spatial');
}

/** Local collision volumes (default: footprint x height). */
export function localCollisionBoxes(def: FurnitureDefinition): LocalBox[] {
  if (def.collisionVolumes?.length) return def.collisionVolumes;
  return [{ x0: 0, y0: 0, z0: 0, x1: def.footprint.w, y1: def.footprint.d, z1: def.height }];
}

/** Collision volumes in world space for a definition at a rotation whose rotated footprint starts at `origin`. */
export function worldCollisionBoxes(def: FurnitureDefinition, absRot: number, origin: { x0: number; y0: number; z0: number }): AABB[] {
  const { w, d } = def.footprint;
  return localCollisionBoxes(def).map((b) => {
    const r = rotateLocalRect(b, w, d, absRot);
    return { x0: origin.x0 + r.x0, y0: origin.y0 + r.y0, z0: origin.z0 + b.z0, x1: origin.x0 + r.x1, y1: origin.y0 + r.y1, z1: origin.z0 + b.z1 };
  });
}

export function anyOverlap3(a: AABB[], b: AABB[]): boolean {
  for (const x of a) for (const y of b) if (overlap3(x, y)) return true;
  return false;
}
