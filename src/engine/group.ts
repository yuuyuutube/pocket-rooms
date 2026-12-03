/**
 * Group operations (STAGE 4.4), pure: move / rotate / raise / lower / duplicate a selection of
 * placed furniture while keeping every relative position, including different heights.
 *
 * Only the selection *roots* move (items whose parent is not selected); everything they carry
 * rides along through its parent link, exactly as a single drag does. The result is validated
 * as a whole against the final room: every moved item must be legal, otherwise the operation
 * reports why and the caller commits nothing. Nothing is ever dropped silently.
 */
import type { FurnitureInstance, RoomData, Rotation } from '../model/types';
import { EPS } from './config';
import { nearestRotation, rotateVec, rotatedSize, unrotateLocalPoint, type AABB } from './geometry';
import { applyDrop, roomShape, validatePlacement, type DropTarget, type Invalid } from './placement';
import { resolveRoom, resolvedSurfaces, type Catalog, type ResolvedInstance, type ResolvedMap } from './resolve';
import { newId } from '../model/room';

export type GroupReason = Invalid | 'ground' | 'rotation' | 'wall' | 'missing';

export const GROUP_REASON_TEXT: Record<GroupReason, string> = {
  bounds: '超出房間範圍',
  collision: '會和其他家具重疊',
  surface: '離開了承載面',
  wall: '壁掛家具不能整組旋轉或離開牆面',
  height: '超出可建造高度',
  ground: '地面家具不能懸空',
  rotation: '有家具沒有這個方向的圖',
  missing: '家具定義遺失',
};

export interface GroupProblem { id: string; reason: GroupReason }

export interface GroupResult {
  room: RoomData;
  ok: boolean;
  problems: GroupProblem[];
  /** Every instance that moved (roots + what they carry). */
  moved: Set<string>;
}

export interface GroupTransform {
  dx?: number;
  dy?: number;
  dz?: number;
  /** Quarter turns (same direction as furniture rotation). */
  turns?: number;
}

const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

const sameSize = (f: { w: number; d: number }, a: number, b: number) => {
  const x = rotatedSize(f.w, f.d, a), y = rotatedSize(f.w, f.d, b);
  return Math.abs(x.w - y.w) < EPS && Math.abs(x.d - y.d) < EPS;
};

/** The selection plus everything carried by it. */
export function closureOf(room: RoomData, ids: Iterable<string>): Set<string> {
  const children = new Map<string, string[]>();
  for (const i of room.furnitureInstances) {
    if (!i.parentInstanceId) continue;
    const list = children.get(i.parentInstanceId);
    if (list) list.push(i.instanceId);
    else children.set(i.parentInstanceId, [i.instanceId]);
  }
  const exists = new Set(room.furnitureInstances.map((i) => i.instanceId));
  const out = new Set<string>();
  const walk = (x: string) => {
    if (out.has(x)) return;
    out.add(x);
    for (const c of children.get(x) ?? []) walk(c);
  };
  for (const id of ids) if (exists.has(id)) walk(id);
  return out;
}

/** Selected items whose parent is not selected (in room order). */
export function rootsOf(room: RoomData, closure: Set<string>): FurnitureInstance[] {
  return room.furnitureInstances.filter((i) => closure.has(i.instanceId) && !(i.parentInstanceId && closure.has(i.parentInstanceId)));
}

/** XY bounds of resolved boxes. */
export function boundsOf(boxes: AABB[]): AABB {
  const b = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity };
  for (const x of boxes) {
    b.x0 = Math.min(b.x0, x.x0); b.y0 = Math.min(b.y0, x.y0); b.z0 = Math.min(b.z0, x.z0);
    b.x1 = Math.max(b.x1, x.x1); b.y1 = Math.max(b.y1, x.y1); b.z1 = Math.max(b.z1, x.z1);
  }
  return b;
}

/** Rotates a box's XY extent by quarter turns around the origin. */
function turnBox(b: AABB, turns: number): AABB {
  const [ax, ay] = rotateVec(b.x0, b.y0, turns);
  const [bx, by] = rotateVec(b.x1, b.y1, turns);
  return { x0: Math.min(ax, bx), y0: Math.min(ay, by), z0: b.z0, x1: Math.max(ax, bx), y1: Math.max(ay, by), z1: b.z1 };
}

/**
 * Moves / turns the selection. Turning keeps the selection's floor bounds anchored at the same
 * min corner, so a group turned in place stays where it was (and on the grid).
 */
export function transformGroup(room: RoomData, catalog: Catalog, ids: Iterable<string>, t: GroupTransform): GroupResult {
  const closure = closureOf(room, ids);
  const resolved = resolveRoom(room, catalog);
  const roots = rootsOf(room, closure);
  const problems: GroupProblem[] = [];
  const turns = ((t.turns ?? 0) % 4 + 4) % 4;
  const dx = t.dx ?? 0, dy = t.dy ?? 0, dz = t.dz ?? 0;

  const rr = roots.map((i) => resolved.get(i.instanceId)!).filter(Boolean);
  let shiftX = dx, shiftY = dy;
  if (turns) {
    const before = boundsOf(rr.map((r) => r.box));
    const after = boundsOf(rr.map((r) => turnBox(r.box, turns)));
    shiftX += before.x0 - after.x0;
    shiftY += before.y0 - after.y0;
  }

  const replaced = new Map<string, FurnitureInstance>();
  for (const r of rr) {
    const id = r.inst.instanceId;
    if (r.missing) { problems.push({ id, reason: 'missing' }); continue; }
    const box = turns ? turnBox(r.box, turns) : r.box;
    const x0 = round6(box.x0 + shiftX), y0 = round6(box.y0 + shiftY);
    const want = ((r.absRot + turns) % 4) as Rotation;
    const rot = nearestRotation(r.def, want);
    // definitions without that facing are fine when they are symmetric (same footprint), e.g. blocks
    const fits = rot === want || sameSize(r.def.footprint, rot, want);
    if (turns && !fits && r.def.placementType !== 'wall') { problems.push({ id, reason: 'rotation' }); continue; }
    let target: DropTarget | undefined;
    if (r.parentId) {
      // carried by something outside the selection: it can only slide on that surface
      if (Math.abs(dz) > EPS) { problems.push({ id, reason: 'surface' }); continue; }
      const parent = resolved.get(r.parentId);
      const surf = parent && resolvedSurfaces(parent).find((s) => s.surfaceId === r.inst.surfaceId);
      if (!parent || !surf) { problems.push({ id, reason: 'surface' }); continue; }
      const s = rotatedSize(r.def.footprint.w, r.def.footprint.d, rot);
      if (x0 < surf.rect.x0 - EPS || y0 < surf.rect.y0 - EPS || x0 + s.w > surf.rect.x1 + EPS || y0 + s.d > surf.rect.y1 + EPS) {
        problems.push({ id, reason: 'surface' });
        continue;
      }
      // exact slide (no re-snap), expressed in the parent's unrotated frame
      const local = unrotateLocalPoint(x0 + s.w / 2 - parent.box.x0, y0 + s.d / 2 - parent.box.y0, parent.def.footprint.w, parent.def.footprint.d, parent.absRot);
      target = {
        kind: 'surface',
        rotation: (((rot - parent.absRot) % 4) + 4) % 4 as Rotation,
        position: { x: x0, y: y0, z: surf.z },
        parentInstanceId: parent.inst.instanceId,
        surfaceId: surf.surfaceId,
        localPosition: { x: round6(local.x), y: round6(local.y) },
      };
    } else if (r.wall) {
      if (turns) { problems.push({ id, reason: 'wall' }); continue; }
      const z = round6(r.box.z0 + dz);
      target = r.wall === 'right'
        ? { kind: 'wall', rotation: r.inst.rotation, position: { x: round6(r.box.x0 + dx), y: 0, z } }
        : { kind: 'wall', rotation: r.inst.rotation, position: { x: 0, y: round6(r.box.y0 + dy), z } };
    } else if (r.spatial) {
      target = { kind: 'spatial', rotation: rot, position: { x: x0, y: y0, z: round6(r.box.z0 + dz) } };
    } else {
      if (Math.abs(dz) > EPS) { problems.push({ id, reason: 'ground' }); continue; }
      target = { kind: 'floor', rotation: rot, position: { x: x0, y: y0, z: 0 } };
    }
    replaced.set(id, applyDrop(r.inst, target));
  }

  const next: RoomData = { ...room, furnitureInstances: room.furnitureInstances.map((i) => replaced.get(i.instanceId) ?? i) };
  if (!problems.length) problems.push(...validateMoved(next, catalog, closure));
  return { room: next, ok: problems.length === 0, problems, moved: closure };
}

/** Validates the given instances where they are in `room` (each against everything else). */
export function validateMoved(room: RoomData, catalog: Catalog, ids: Set<string>, resolved: ResolvedMap = resolveRoom(room, catalog)): GroupProblem[] {
  const shape = roomShape(room);
  const out: GroupProblem[] = [];
  for (const id of ids) {
    const cand = resolved.get(id);
    if (!cand) continue;
    if (cand.missing) { out.push({ id, reason: 'missing' }); continue; }
    const v = validatePlacement(shape, resolved, cand, new Set());
    if (!v.ok) out.push({ id, reason: v.reason ?? 'collision' });
  }
  return out;
}

/** Fresh copies of the selection (new instance ids, internal links and groups remapped). */
export function cloneSelection(room: RoomData, ids: Iterable<string>): FurnitureInstance[] {
  const closure = closureOf(room, ids);
  const map = new Map([...closure].map((id) => [id, newId('fi')]));
  const groups = new Map<string, string>();
  return room.furnitureInstances.filter((i) => closure.has(i.instanceId)).map((src) => {
    const copy: FurnitureInstance = JSON.parse(JSON.stringify(src));
    copy.instanceId = map.get(src.instanceId)!;
    if (copy.parentInstanceId && map.has(copy.parentInstanceId)) copy.parentInstanceId = map.get(copy.parentInstanceId);
    if (copy.groupId) copy.groupId = groups.get(copy.groupId) ?? groups.set(copy.groupId, newId('grp')).get(copy.groupId)!;
    return copy;
  });
}

/**
 * Duplicates the selection next to itself: tries offsets ring by ring (same height first) and
 * returns the first fully valid placement of the copy, or undefined.
 */
export function duplicateGroup(room: RoomData, catalog: Catalog, ids: Iterable<string>): { room: RoomData; ids: string[] } | undefined {
  const copies = cloneSelection(room, ids);
  if (!copies.length) return undefined;
  const withCopies: RoomData = { ...room, furnitureInstances: [...room.furnitureInstances, ...copies] };
  const copyIds = copies.map((c) => c.instanceId);
  const resolved = resolveRoom(withCopies, catalog);
  const roots = rootsOf(withCopies, new Set(copyIds)).map((i) => resolved.get(i.instanceId)!).filter(Boolean);
  const b = boundsOf(roots.map((r) => r.box));
  // whole steps keep every item on its own grid (whole or quarter)
  const stepX = Math.max(1, Math.ceil(b.x1 - b.x0 - EPS));
  const stepY = Math.max(1, Math.ceil(b.y1 - b.y0 - EPS));
  const offsets: Array<[number, number]> = [[stepX, 0], [0, stepY], [-stepX, 0], [0, -stepY], [stepX, stepY], [-stepX, -stepY], [stepX, -stepY], [-stepX, stepY]];
  const seen = new Set(offsets.map(([x, y]) => `${x},${y}`));
  const R = Math.min(48, Math.max(room.size.w, room.size.d));
  for (let ring = 1; ring <= R; ring++) {
    for (let dy = -ring; dy <= ring; dy++) for (let dx = -ring; dx <= ring; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring || seen.has(`${dx},${dy}`)) continue;
      offsets.push([dx, dy]);
    }
  }
  for (const [dx, dy] of offsets) {
    const r = transformGroup(withCopies, catalog, copyIds, { dx, dy });
    if (r.ok) return { room: r.room, ids: copyIds };
  }
  return undefined;
}

/** Instances whose bottom is at this height (within a small tolerance). */
export function atHeight(resolved: ResolvedMap, z: number): string[] {
  return [...resolved.values()].filter((r) => Math.abs(r.box.z0 - z) < 1e-3).map((r) => r.inst.instanceId);
}

/** Instances whose bottom lies in [z0, z1]. */
export function inHeightRange(resolved: ResolvedMap, z0: number, z1: number): string[] {
  return [...resolved.values()].filter((r) => r.box.z0 >= z0 - 1e-6 && r.box.z0 <= z1 + 1e-6).map((r) => r.inst.instanceId);
}

export type { ResolvedInstance };
