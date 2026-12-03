/**
 * Batch building (STAGE 4.4c, §10.2 / §10.3): repeats a selection along directions (grid: rows,
 * columns, floors with gaps) or as stairs (direction, step run, step rise). Pure functions.
 *
 * Every copy is a full clone of the selection (with what it carries) moved by one offset and
 * checked with the same rules as moving a group (`transformGroup`): bounds, 3D collision with
 * the room and with the copies already accepted, floor furniture cannot float, wall furniture
 * only slides along its wall. Copies that fail are reported (which copy, which item, why) and are
 * never added silently; the caller decides whether to place only the good ones.
 */
import type { RoomData } from '../model/types';
import type { AABB } from './geometry';
import type { Catalog } from './resolve';
import { resolveRoom } from './resolve';
import { addInstances } from '../model/room';
import { boundsOf, cloneSelection, closureOf, rootsOf, transformGroup, type GroupProblem } from './group';

export type ArrayDir = 'x+' | 'x-' | 'y+' | 'y-';

export type ArraySpec =
  | { kind: 'grid'; nx: number; ny: number; nz: number; dirX: 1 | -1; dirY: 1 | -1; gap: number; gapZ: number }
  | { kind: 'stairs'; dir: ArrayDir; count: number; run: number; rise: number };

export const ARRAY_LIMITS = { perAxis: 30, copies: 400, steps: 64, items: 2000 };

export interface Offset { x: number; y: number; z: number }

const r6 = (v: number) => Math.round(v * 1e6) / 1e6 || 0;
const DIR: Record<ArrayDir, [number, number]> = { 'x+': [1, 0], 'x-': [-1, 0], 'y+': [0, 1], 'y-': [0, -1] };

/** Size of the selection (what one copy occupies). */
export function selectionSize(room: RoomData, catalog: Catalog, ids: Iterable<string>) {
  const closure = closureOf(room, ids);
  const resolved = resolveRoom(room, catalog);
  const boxes = [...closure].map((id) => resolved.get(id)?.box).filter((b): b is NonNullable<typeof b> => !!b);
  const b = boundsOf(boxes);
  return { w: r6(b.x1 - b.x0), d: r6(b.y1 - b.y0), h: r6(b.z1 - b.z0), z0: b.z0 };
}

/** Default stair step for a selection: one footprint forward, one height up. */
export function defaultStairs(size: { w: number; d: number; h: number }, dir: ArrayDir = 'x+'): ArraySpec {
  const run = dir[0] === 'x' ? size.w : size.d;
  return { kind: 'stairs', dir, count: 6, run: run || 1, rise: size.h || 0.125 };
}

/** Offsets of every copy (the original, offset 0, is not included). */
export function arrayOffsets(spec: ArraySpec, size: { w: number; d: number; h: number }): Offset[] {
  const out: Offset[] = [];
  if (spec.kind === 'grid') {
    const nx = clampInt(spec.nx, 1, ARRAY_LIMITS.perAxis), ny = clampInt(spec.ny, 1, ARRAY_LIMITS.perAxis), nz = clampInt(spec.nz, 1, ARRAY_LIMITS.perAxis);
    const sx = (size.w + Math.max(0, spec.gap)) * spec.dirX;
    const sy = (size.d + Math.max(0, spec.gap)) * spec.dirY;
    const sz = size.h + Math.max(0, spec.gapZ);
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (!i && !j && !k) continue;
      out.push({ x: r6(i * sx), y: r6(j * sy), z: r6(k * sz) });
      if (out.length >= ARRAY_LIMITS.copies) return out;
    }
    return out;
  }
  const [dx, dy] = DIR[spec.dir];
  const n = clampInt(spec.count, 2, ARRAY_LIMITS.steps);
  for (let i = 1; i < n; i++) out.push({ x: r6(dx * spec.run * i), y: r6(dy * spec.run * i), z: r6(spec.rise * i) });
  return out;
}

function clampInt(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Math.floor(isFinite(v) ? v : min)));
}

export interface ArrayCopy {
  offset: Offset;
  /** Instance ids of this copy (fresh). */
  ids: string[];
  ok: boolean;
  problems: GroupProblem[];
}

export interface ArrayResult {
  /** The room with every accepted copy added (bad copies are not in it). */
  room: RoomData;
  copies: ArrayCopy[];
  /** Ids of every accepted copy, in order. */
  added: string[];
  /** Where each item of every rejected copy would have gone (for the red preview). */
  badBoxes: AABB[];
  good: number;
  bad: number;
  /** Fewer copies were made than asked: a batch never creates more than ARRAY_LIMITS.items. */
  tooMany: boolean;
}

/**
 * Builds every copy. Each one is validated against the room plus the copies accepted before it,
 * so overlapping copies (a gap that is too small, stairs that run into themselves) are caught too.
 */
export function buildArray(room: RoomData, catalog: Catalog, ids: Iterable<string>, offsets: Offset[]): ArrayResult {
  const closure = closureOf(room, ids);
  const srcIds = room.furnitureInstances.filter((i) => closure.has(i.instanceId)).map((i) => i.instanceId);
  const max = Math.floor(ARRAY_LIMITS.items / Math.max(1, srcIds.length));
  const tooMany = offsets.length > max;
  const list = offsets.slice(0, max);
  const resolved = resolveRoom(room, catalog);
  const roots = rootsOf(room, closure).map((i) => i.instanceId);
  // a wall item can only be repeated along its own wall
  const wallRoots = roots.filter((id) => resolved.get(id)?.wall);

  let acc = room;
  const copies: ArrayCopy[] = [];
  const added: string[] = [];
  const badBoxes: AABB[] = [];
  for (const offset of list) {
    const clones = cloneSelection(room, closure); // same order as srcIds
    const cloneIds = clones.map((c) => c.instanceId);
    const cloneOf = new Map(srcIds.map((id, n) => [id, cloneIds[n]]));
    const t = transformGroup(addInstances(acc, clones), catalog, cloneIds, { dx: offset.x, dy: offset.y, dz: offset.z });
    let problems = t.problems;
    const offWall = wallRoots.filter((id) => (resolved.get(id)!.wall === 'right' ? Math.abs(offset.y) : Math.abs(offset.x)) > 1e-6).map((id) => cloneOf.get(id)!);
    if (offWall.length) problems = [...offWall.map((id) => ({ id, reason: 'wall' as const })), ...problems.filter((p) => !offWall.includes(p.id))];
    const ok = problems.length === 0;
    if (ok) {
      acc = t.room;
      added.push(...cloneIds);
    } else {
      for (const id of srcIds) {
        const b = resolved.get(id)?.box;
        if (b) badBoxes.push({ x0: b.x0 + offset.x, y0: b.y0 + offset.y, z0: b.z0 + offset.z, x1: b.x1 + offset.x, y1: b.y1 + offset.y, z1: b.z1 + offset.z });
      }
    }
    copies.push({ offset, ids: cloneIds, ok, problems });
  }
  const good = copies.filter((c) => c.ok).length;
  return { room: acc, copies, added, badBoxes, good, bad: copies.length - good, tooMany };
}
