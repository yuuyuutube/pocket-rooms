import type { FurnitureDefinition, FurnitureInstance, RoomData, Rotation } from '../model/types';
import { ENGINE, EPS } from './config';
import {
  type AABB,
  acceptsTags,
  containsRect,
  isFlatWallItem,
  isWholeFootprint,
  nearestRotation,
  overlap1,
  overlap3,
  overlapXY,
  rotatedSize,
  unrotateLocalPoint,
} from './geometry';
import { clamp, gridToScreen, screenToGrid, screenToWall, snap, type Vec2, type WallSide } from './iso';
import {
  type ResolvedInstance,
  type ResolvedMap,
  type ResolvedSurface,
  resolveOne,
  resolvedSurfaces,
} from './resolve';

export type Invalid = 'bounds' | 'collision' | 'surface' | 'wall';
export interface Validity { ok: boolean; reason?: Invalid; blockers: string[] }

export interface RoomShape {
  size: { w: number; d: number };
  wallHeight: number;
  leftWall: boolean;
  rightWall: boolean;
}

export function roomShape(room: RoomData): RoomShape {
  return {
    size: room.size,
    wallHeight: room.wallData.height,
    leftWall: room.wallData.left.visible,
    rightWall: room.wallData.right.visible,
  };
}

const isProtrudingWall = (r: ResolvedInstance) => r.def.placementType === 'wall' && !isFlatWallItem(r.def);

/**
 * Checks whether `cand` (already resolved at its candidate position) may exist in the room.
 * `ignore` holds ids that are being moved together with the candidate (its subtree).
 */
export function validatePlacement(
  shape: RoomShape,
  resolved: ResolvedMap,
  cand: ResolvedInstance,
  ignore: Set<string>,
): Validity {
  const blockers: string[] = [];
  const { def, box } = cand;
  const W = shape.size.w;
  const D = shape.size.d;

  if (cand.parentId) {
    const parent = resolved.get(cand.parentId);
    if (!parent) return { ok: false, reason: 'surface', blockers };
    const surf = resolvedSurfaces(parent).find((s) => s.surfaceId === cand.inst.surfaceId);
    if (!surf || !acceptsTags(surf, def.stackTags)) return { ok: false, reason: 'surface', blockers };
    if (!containsRect(surf.rect, box)) return { ok: false, reason: 'bounds', blockers };
    for (const o of resolved.values()) {
      if (ignore.has(o.inst.instanceId) || o.parentId !== cand.parentId) continue;
      if (o.inst.surfaceId !== cand.inst.surfaceId) continue;
      if (o.def.collisionType === 'none' || def.collisionType === 'none') continue;
      if (overlapXY(o.box, box)) blockers.push(o.inst.instanceId);
    }
    return blockers.length ? { ok: false, reason: 'collision', blockers } : { ok: true, blockers };
  }

  if (def.placementType === 'wall') {
    const wall = cand.wall!;
    if ((wall === 'left' && !shape.leftWall) || (wall === 'right' && !shape.rightWall)) {
      return { ok: false, reason: 'wall', blockers };
    }
    const len = wall === 'right' ? W : D;
    const a0 = wall === 'right' ? box.x0 : box.y0;
    const a1 = wall === 'right' ? box.x1 : box.y1;
    if (a0 < -EPS || a1 > len + EPS || box.z0 < -EPS || box.z1 > shape.wallHeight + EPS) {
      return { ok: false, reason: 'bounds', blockers };
    }
    const protrudes = isProtrudingWall(cand);
    for (const o of resolved.values()) {
      if (ignore.has(o.inst.instanceId) || o.parentId) continue;
      if (o.def.placementType === 'wall') {
        if (o.wall !== wall) continue;
        const b0 = wall === 'right' ? o.box.x0 : o.box.y0;
        const b1 = wall === 'right' ? o.box.x1 : o.box.y1;
        if (overlap1(a0, a1, b0, b1) && overlap1(box.z0, box.z1, o.box.z0, o.box.z1)) blockers.push(o.inst.instanceId);
      } else if (protrudes && o.def.collisionType === 'solid' && overlap3(o.box, box)) {
        blockers.push(o.inst.instanceId);
      }
    }
    return blockers.length ? { ok: false, reason: 'collision', blockers } : { ok: true, blockers };
  }

  if (box.x0 < -EPS || box.y0 < -EPS || box.x1 > W + EPS || box.y1 > D + EPS) {
    return { ok: false, reason: 'bounds', blockers };
  }
  for (const o of resolved.values()) {
    if (ignore.has(o.inst.instanceId) || o.parentId) continue;
    if (def.placementType === 'rug') {
      if (o.def.placementType === 'rug' && overlapXY(o.box, box)) blockers.push(o.inst.instanceId);
      continue;
    }
    if (def.collisionType !== 'solid') continue;
    if (o.def.placementType === 'rug' || o.def.collisionType !== 'solid') continue;
    if (o.def.placementType === 'wall') {
      if (isProtrudingWall(o) && overlap3(o.box, box)) blockers.push(o.inst.instanceId);
      continue;
    }
    if (overlapXY(o.box, box)) blockers.push(o.inst.instanceId);
  }
  return blockers.length ? { ok: false, reason: 'collision', blockers } : { ok: true, blockers };
}

/** A concrete placement proposal for one instance (root of a moved subtree). */
export interface DropTarget {
  kind: 'floor' | 'surface' | 'wall';
  rotation: Rotation;
  position: { x: number; y: number; z: number };
  parentInstanceId?: string;
  surfaceId?: string;
  localPosition?: { x: number; y: number };
}

export function applyDrop(inst: FurnitureInstance, t: DropTarget): FurnitureInstance {
  const next: FurnitureInstance = { ...inst, rotation: t.rotation, position: { ...t.position } };
  if (t.kind === 'surface') {
    next.parentInstanceId = t.parentInstanceId;
    next.surfaceId = t.surfaceId;
    next.localPosition = t.localPosition;
  } else {
    delete next.parentInstanceId;
    delete next.surfaceId;
    delete next.localPosition;
  }
  return next;
}

export function snapStep(def: FurnitureDefinition): number {
  return isWholeFootprint(def.footprint.w, def.footprint.d) ? 1 : ENGINE.subGrid;
}

/** Floor drop: footprint centred on the pointer, snapped, clamped into the room. */
export function floorTarget(shape: RoomShape, def: FurnitureDefinition, rot: Rotation, g: Vec2): DropTarget {
  const r = nearestRotation(def, rot);
  const s = rotatedSize(def.footprint.w, def.footprint.d, r);
  const step = snapStep(def);
  const x = clamp(snap(g.x - s.w / 2, step), 0, Math.max(0, shape.size.w - s.w));
  const y = clamp(snap(g.y - s.d / 2, step), 0, Math.max(0, shape.size.d - s.d));
  return { kind: 'floor', rotation: r, position: { x, y, z: 0 } };
}

/** Surface drop: `absRot` is the wanted absolute rotation of the child. Returns undefined when it cannot fit. */
export function surfaceTarget(
  surf: ResolvedSurface,
  def: FurnitureDefinition,
  absRot: Rotation,
  g: Vec2,
): DropTarget | undefined {
  const parent = surf.owner;
  const r = nearestRotation(def, absRot);
  const s = rotatedSize(def.footprint.w, def.footprint.d, r);
  const { rect } = surf;
  if (s.w > rect.x1 - rect.x0 + EPS || s.d > rect.y1 - rect.y0 + EPS) return undefined;
  const step = ENGINE.subGrid;
  const x0 = clamp(rect.x0 + snap(g.x - s.w / 2 - rect.x0, step), rect.x0, rect.x1 - s.w);
  const y0 = clamp(rect.y0 + snap(g.y - s.d / 2 - rect.y0, step), rect.y0, rect.y1 - s.d);
  const cx = x0 + s.w / 2 - parent.box.x0;
  const cy = y0 + s.d / 2 - parent.box.y0;
  const pw = parent.def.footprint.w;
  const pd = parent.def.footprint.d;
  const local = unrotateLocalPoint(cx, cy, pw, pd, parent.absRot);
  const rel = (((r - parent.absRot) % 4) + 4) % 4 as Rotation;
  return {
    kind: 'surface',
    rotation: rel,
    position: { x: x0, y: y0, z: surf.z },
    parentInstanceId: parent.inst.instanceId,
    surfaceId: surf.surfaceId,
    localPosition: { x: round6(local.x), y: round6(local.y) },
  };
}

/** Wall drop from a screen point. Picks the wall the pointer is over. */
export function wallTarget(shape: RoomShape, def: FurnitureDefinition, p: Vec2, prefer?: WallSide): DropTarget | undefined {
  const sides: WallSide[] = [];
  const first: WallSide = prefer ?? (p.x >= 0 ? 'right' : 'left');
  const second: WallSide = first === 'right' ? 'left' : 'right';
  for (const s of [first, second]) {
    if ((s === 'left' && shape.leftWall) || (s === 'right' && shape.rightWall)) sides.push(s);
  }
  if (!sides.length) return undefined;
  const side = sides[0];
  const rot = (side === 'right' ? 0 : 1) as Rotation;
  const len = side === 'right' ? shape.size.w : shape.size.d;
  const w = def.footprint.w;
  const h = def.height;
  // The anchor sits at the footprint centre, d/2 in front of the wall: project it back onto the plane.
  const off = side === 'right' ? gridToScreen(0, def.footprint.d / 2) : gridToScreen(def.footprint.d / 2, 0);
  const wp = screenToWall(p.x - off.x, p.y - off.y, side);
  const along = clamp(snap(wp.along - w / 2, 0.25), 0, Math.max(0, len - w));
  // The point is the item's anchor: footprint centre at its bottom edge.
  const z = clamp(snap(wp.z, ENGINE.wallZSnap), 0, Math.max(0, shape.wallHeight - h));
  return {
    kind: 'wall',
    rotation: rot,
    position: side === 'right' ? { x: along, y: 0, z } : { x: 0, y: along, z },
  };
}

const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

/** Resolves a candidate instance at a drop target. */
export function resolveCandidate(
  inst: FurnitureInstance,
  def: FurnitureDefinition,
  target: DropTarget,
  resolved: ResolvedMap,
): ResolvedInstance {
  const next = applyDrop(inst, target);
  const parent = target.parentInstanceId ? resolved.get(target.parentInstanceId) : undefined;
  return resolveOne(next, def, parent);
}

/**
 * Finds the best drop for a screen point (world px).
 * Surfaces are hit-tested front-to-back using the current draw order.
 */
export function computeDrop(opts: {
  shape: RoomShape;
  resolved: ResolvedMap;
  drawOrder: string[];
  def: FurnitureDefinition;
  rotation: Rotation;
  point: Vec2;
  exclude: Set<string>;
}): DropTarget | undefined {
  const { shape, resolved, drawOrder, def, rotation, point, exclude } = opts;
  if (def.placementType === 'wall') return wallTarget(shape, def, point);
  if (def.stackTags.length && def.placementType === 'floor') {
    const order = new Map(drawOrder.map((id, i) => [id, i]));
    let best: { t: DropTarget; rank: number } | undefined;
    for (const r of resolved.values()) {
      if (exclude.has(r.inst.instanceId) || !r.def.surfaces.length) continue;
      for (const surf of resolvedSurfaces(r)) {
        if (!acceptsTags(surf, def.stackTags)) continue;
        const g = screenToGrid(point.x, point.y, surf.z);
        const m = 0.12;
        if (g.x < surf.rect.x0 - m || g.x > surf.rect.x1 + m || g.y < surf.rect.y0 - m || g.y > surf.rect.y1 + m) continue;
        const t = surfaceTarget(surf, def, rotation, g);
        if (!t) continue;
        const rank = (order.get(r.inst.instanceId) ?? 0) * 10 + surf.z;
        if (!best || rank > best.rank) best = { t, rank };
      }
    }
    if (best) return best.t;
  }
  return floorTarget(shape, def, rotation, screenToGrid(point.x, point.y, 0));
}

export function boxCenter(b: AABB): { x: number; y: number; z: number } {
  return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, z: (b.z0 + b.z1) / 2 };
}
