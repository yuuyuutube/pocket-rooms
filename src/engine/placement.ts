import type { FurnitureDefinition, FurnitureInstance, RoomData, Rotation } from '../model/types';
import { ENGINE, EPS, HALF_H, HALF_W } from './config';
import {
  type AABB,
  acceptsTags,
  anyOverlap3,
  containsRect,
  isFlatWallItem,
  isSpatial,
  isWholeFootprint,
  nearestRotation,
  overlap1,
  overlap3,
  overlapXY,
  placementModes,
  rotatedSize,
  unrotateLocalPoint,
} from './geometry';
import { clamp, gridToScreen, screenToGrid, screenToWall, snap, type Vec2, type WallSide } from './iso';
import {
  type ResolvedInstance,
  type ResolvedMap,
  type ResolvedSurface,
  collisionBoxes,
  resolveOne,
  resolvedSurfaces,
} from './resolve';

export type Invalid = 'bounds' | 'collision' | 'surface' | 'wall' | 'height';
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

const isWall = (r: ResolvedInstance) => r.def.placementType === 'wall';
const isProtrudingWall = (r: ResolvedInstance) => isWall(r) && !isFlatWallItem(r.def);
const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

/** Whether a surface may carry a definition. Spatial items are never parented. */
export function surfaceAccepts(surf: { kind: 'items' | 'ground'; accepts: string[] }, def: FurnitureDefinition): boolean {
  if (isSpatial(def)) return false;
  const modes = placementModes(def);
  if (surf.kind === 'ground') {
    if (def.placementType !== 'floor') return false;
    return modes.includes('ground') || (modes.includes('surface') && acceptsTags(surf, def.stackTags));
  }
  return modes.includes('surface') && acceptsTags(surf, def.stackTags);
}

/**
 * Collision between two resolved instances, in real 3D space (never screen overlap).
 * Touching faces do not collide.
 */
export function collides(a: ResolvedInstance, b: ResolvedInstance): boolean {
  const ca = a.def.collisionType;
  const cb = b.def.collisionType;
  if (ca === 'none' || cb === 'none') return false;
  // rugs only meet rugs lying at the same level
  if (ca === 'rug' || cb === 'rug') {
    return ca === 'rug' && cb === 'rug' && Math.abs(a.box.z0 - b.box.z0) < 0.05 && overlapXY(a.box, b.box);
  }
  const wa = isWall(a);
  const wb = isWall(b);
  if (wa && wb) {
    if (a.wall === b.wall) {
      const along = a.wall === 'right'
        ? overlap1(a.box.x0, a.box.x1, b.box.x0, b.box.x1)
        : overlap1(a.box.y0, a.box.y1, b.box.y0, b.box.y1);
      return along && overlap1(a.box.z0, a.box.z1, b.box.z0, b.box.z1);
    }
    return isProtrudingWall(a) && isProtrudingWall(b) && overlap3(a.box, b.box);
  }
  // flat wall decorations never meet things standing in the room
  if ((wa && !isProtrudingWall(a)) || (wb && !isProtrudingWall(b))) return false;
  return anyOverlap3(collisionBoxes(a), collisionBoxes(b));
}

function ancestorsOf(resolved: ResolvedMap, cand: ResolvedInstance): Set<string> {
  const out = new Set<string>();
  let p = cand.parentId;
  while (p && !out.has(p)) {
    out.add(p);
    p = resolved.get(p)?.parentId;
  }
  return out;
}

/**
 * Checks whether `cand` (already resolved at its candidate position) may exist in the room.
 * `ignore` holds ids that are being moved together with the candidate (its subtree).
 *
 * 1. Placement-mode rules: surface acceptance, wall visibility, room and build-height bounds.
 * 2. One universal 3D collision pass against every other item (ancestors excluded).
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
    if (!surf || !surfaceAccepts(surf, def)) return { ok: false, reason: 'surface', blockers };
    if (!containsRect(surf.rect, box)) return { ok: false, reason: 'bounds', blockers };
  } else if (isWall(cand)) {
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
  } else if (box.x0 < -EPS || box.y0 < -EPS || box.x1 > W + EPS || box.y1 > D + EPS) {
    return { ok: false, reason: 'bounds', blockers };
  }
  if (!isWall(cand) && (box.z0 < -EPS || box.z1 > ENGINE.maxBuildHeight + EPS)) {
    return { ok: false, reason: 'height', blockers };
  }

  const skip = ancestorsOf(resolved, cand);
  const self = cand.inst.instanceId;
  for (const o of resolved.values()) {
    const id = o.inst.instanceId;
    if (id === self || ignore.has(id) || skip.has(id)) continue;
    // things carried by the candidate move with it
    if (o.parentId && ancestorsOf(resolved, o).has(self)) continue;
    if (collides(cand, o)) blockers.push(id);
  }
  return blockers.length ? { ok: false, reason: 'collision', blockers } : { ok: true, blockers };
}

/** A concrete placement proposal for one instance (root of a moved subtree). */
export interface DropTarget {
  kind: 'floor' | 'surface' | 'wall' | 'spatial';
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

/** Rounds a height to the snap step (steps are binary fractions, so results stay exact). */
export function snapZ(z: number, step: number): number {
  return round6(snap(z, step));
}

/** Floor drop: footprint centred on the pointer, snapped, clamped into the room. */
export function floorTarget(shape: RoomShape, def: FurnitureDefinition, rot: Rotation, g: Vec2): DropTarget {
  return planeTarget(shape, def, rot, g, 0);
}

/**
 * Drop on a horizontal plane at height `z` (z = 0 is the floor). Spatial definitions become
 * 'spatial' targets that keep z (clamped into the build volume); others are floor targets.
 */
export function planeTarget(shape: RoomShape, def: FurnitureDefinition, rot: Rotation, g: Vec2, z: number): DropTarget {
  const r = nearestRotation(def, rot);
  const s = rotatedSize(def.footprint.w, def.footprint.d, r);
  const step = snapStep(def);
  const x = clamp(snap(g.x - s.w / 2, step), 0, Math.max(0, shape.size.w - s.w));
  const y = clamp(snap(g.y - s.d / 2, step), 0, Math.max(0, shape.size.d - s.d));
  if (!isSpatial(def)) return { kind: 'floor', rotation: r, position: { x, y, z: 0 } };
  const zz = clamp(round6(z), 0, Math.max(0, ENGINE.maxBuildHeight - def.height));
  return { kind: 'spatial', rotation: r, position: { x, y, z: zz } };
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
  const step = surf.kind === 'ground' ? snapStep(def) : ENGINE.subGrid;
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

/** Visible face of a box under a screen point: top (z1), front-left (+y) or front-right (+x). */
export interface FaceHit { face: 'top' | 'y' | 'x'; x: number; y: number; z: number }

const within = (v: number, a: number, b: number) => v >= a - EPS && v <= b + EPS;

export function hitBoxFace(b: AABB, p: Vec2): FaceHit | undefined {
  const t = screenToGrid(p.x, p.y, b.z1);
  if (within(t.x, b.x0, b.x1) && within(t.y, b.y0, b.y1)) return { face: 'top', x: t.x, y: t.y, z: b.z1 };
  // plane y = y1: screen x = (x - y1) * HALF_W, screen y = (x + y1) * HALF_H - z * zPx
  const fx = p.x / HALF_W + b.y1;
  const fzy = ((fx + b.y1) * HALF_H - p.y) / ENGINE.zPx;
  if (within(fx, b.x0, b.x1) && within(fzy, b.z0, b.z1)) return { face: 'y', x: fx, y: b.y1, z: fzy };
  // plane x = x1
  const fy = b.x1 - p.x / HALF_W;
  const fzx = ((b.x1 + fy) * HALF_H - p.y) / ENGINE.zPx;
  if (within(fy, b.y0, b.y1) && within(fzx, b.z0, b.z1)) return { face: 'x', x: b.x1, y: fy, z: fzx };
  return undefined;
}

/**
 * Face-contact placement for spatial items: the front-most visible face of any solid floor item
 * under the pointer. Top faces stack exactly on z1 (no height snap); side faces sit flush against
 * the face, with the height snapped relative to the touched box.
 */
export function contactTarget(opts: {
  shape: RoomShape;
  resolved: ResolvedMap;
  drawOrder: string[];
  def: FurnitureDefinition;
  rotation: Rotation;
  point: Vec2;
  exclude: Set<string>;
  zSnap: number;
}): DropTarget | undefined {
  const { shape, resolved, drawOrder, def, rotation, point, exclude, zSnap } = opts;
  const order = new Map(drawOrder.map((id, i) => [id, i]));
  const r = nearestRotation(def, rotation);
  const s = rotatedSize(def.footprint.w, def.footprint.d, r);
  const h = def.height;
  const step = snapStep(def);
  // keeps at least one snap step of overlap with the touched face
  const along = (v: number, lo: number, hi: number, size: number) => {
    const o = Math.min(step, size, hi - lo);
    return clamp(snap(v - size / 2, step), lo - size + o, hi - o);
  };
  let best: { t: DropTarget; rank: number } | undefined;
  for (const o of resolved.values()) {
    const id = o.inst.instanceId;
    if (exclude.has(id) || o.def.collisionType !== 'solid' || o.def.placementType !== 'floor') continue;
    for (const b of collisionBoxes(o)) {
      const hit = hitBoxFace(b, point);
      if (!hit) continue;
      // front-most first: draw order, then box depth for items that are not sorted yet
      const rank = (order.get(id) ?? -1) * 1e4 + (b.x1 + b.y1 + b.z1);
      if (best && rank <= best.rank) continue;
      let x: number;
      let y: number;
      let z: number;
      if (hit.face === 'top') {
        x = along(hit.x, b.x0, b.x1, s.w);
        y = along(hit.y, b.y0, b.y1, s.d);
        z = b.z1;
      } else {
        z = clamp(b.z0 + snap(hit.z - h / 2 - b.z0, zSnap), b.z0, Math.max(b.z0, b.z1 - h));
        if (hit.face === 'y') {
          x = along(hit.x, b.x0, b.x1, s.w);
          y = b.y1;
        } else {
          x = b.x1;
          y = along(hit.y, b.y0, b.y1, s.d);
        }
      }
      x = clamp(x, 0, Math.max(0, shape.size.w - s.w));
      y = clamp(y, 0, Math.max(0, shape.size.d - s.d));
      best = { t: { kind: 'spatial', rotation: r, position: { x: round6(x), y: round6(y), z: round6(z) } }, rank };
    }
  }
  return best?.t;
}

/** How a spatial item picks its height: face contact first (when enabled), else the plane at `plane`. */
export interface SpatialDropOpts { plane: number; contact: boolean; zSnap: number }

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
  spatial?: SpatialDropOpts;
}): DropTarget | undefined {
  const { shape, resolved, drawOrder, def, rotation, point, exclude } = opts;
  if (def.placementType === 'wall') return wallTarget(shape, def, point);
  if (isSpatial(def)) {
    const sp = opts.spatial ?? { plane: 0, contact: true, zSnap: ENGINE.zSnapDefault };
    if (sp.contact) {
      const t = contactTarget({ ...opts, zSnap: sp.zSnap });
      if (t) return t;
    }
    return planeTarget(shape, def, rotation, screenToGrid(point.x, point.y, sp.plane), sp.plane);
  }
  if (def.placementType === 'floor') {
    const order = new Map(drawOrder.map((id, i) => [id, i]));
    let best: { t: DropTarget; rank: number } | undefined;
    for (const r of resolved.values()) {
      if (exclude.has(r.inst.instanceId) || !r.def.surfaces.length) continue;
      for (const surf of resolvedSurfaces(r)) {
        if (!surfaceAccepts(surf, def)) continue;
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
