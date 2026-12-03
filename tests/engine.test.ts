import { describe, expect, it } from 'vitest';
import { gridToScreen, screenToGrid, screenToWall } from '../src/engine/iso';
import { rotateLocalPoint, rotatedSize, unrotateLocalPoint } from '../src/engine/geometry';
import {
  applyDrop, computeDrop, floorTarget, resolveCandidate, roomShape, surfaceTarget, validatePlacement, wallTarget,
} from '../src/engine/placement';
import { resolveRoom, resolvedSurfaces, subtreeIds } from '../src/engine/resolve';
import { depthSort, hiddenInside, type SortItem } from '../src/engine/depthSort';
import { History, addInstances, cloneSubtree, createRoom, removeInstances, replaceInstance } from '../src/model/room';
import type { FurnitureInstance, RoomData, Rotation } from '../src/model/types';
import { MY_FIRST_ROOM } from '../src/content/furniture/my-first-room';
import { BLOCK_STUDIO } from '../src/content/furniture/block-studio';
import { referenceRoom, sampleRoom, emptyRoom, skyLabRoom } from '../src/content/rooms/seed';
import { complexRoom } from './fixtures';

const defs = new Map([...MY_FIRST_ROOM, ...BLOCK_STUDIO].map((d) => [d.id, d]));
const catalog = { get: (id: string) => defs.get(id) };
const def = (id: string) => defs.get(id)!;

let n = 0;
const inst = (furnitureId: string, x: number, y: number, rotation: Rotation = 0, extra: Partial<FurnitureInstance> = {}): FurnitureInstance => ({
  instanceId: `t${n++}`, furnitureId, rotation, position: { x, y, z: 0 }, ...extra,
});

function validAll(room: RoomData) {
  const res = resolveRoom(room, catalog);
  const shape = roomShape(room);
  const bad: string[] = [];
  for (const r of res.values()) {
    const others = new Map(res);
    const v = validatePlacement(shape, others, r, new Set([r.inst.instanceId]));
    if (!v.ok) bad.push(`${r.def.id}:${v.reason}:${v.blockers.map((b) => res.get(b)?.def.id).join(',')}`);
  }
  return bad;
}

describe('projection', () => {
  it('grid <-> screen round trips at any height', () => {
    for (const [x, y, z] of [[0, 0, 0], [3.5, 2.25, 0], [7, 1, 1.2], [2, 6, 0.62]]) {
      const s = gridToScreen(x, y, z);
      const g = screenToGrid(s.x, s.y, z);
      expect(g.x).toBeCloseTo(x, 6);
      expect(g.y).toBeCloseTo(y, 6);
    }
  });

  it('wall projection inverts on both walls', () => {
    const a = gridToScreen(3, 0, 1.5);
    expect(screenToWall(a.x, a.y, 'right')).toEqual({ along: expect.closeTo(3, 6), z: expect.closeTo(1.5, 6) });
    const b = gridToScreen(0, 2.5, 0.75);
    const w = screenToWall(b.x, b.y, 'left');
    expect(w.along).toBeCloseTo(2.5, 6);
    expect(w.z).toBeCloseTo(0.75, 6);
  });

  it('snaps to the same tile at every zoom level (1)', () => {
    const room = createRoom('t', 8, 8);
    const shape = roomShape(room);
    const world = gridToScreen(3.4, 5.6);
    for (const zoom of [0.4, 1, 1.7, 2.9]) {
      const offset = { x: 412.3, y: -87.1 };
      const client = { x: world.x * zoom + offset.x, y: world.y * zoom + offset.y };
      const back = { x: (client.x - offset.x) / zoom, y: (client.y - offset.y) / zoom };
      const t = floorTarget(shape, def('mfr-round-table'), 0, screenToGrid(back.x, back.y));
      expect(t.position).toEqual({ x: 3, y: 5, z: 0 });
    }
  });
});

describe('placement rules', () => {
  it('never leaves the room (2)', () => {
    const room = createRoom('t', 6, 6);
    const shape = roomShape(room);
    const t = floorTarget(shape, def('mfr-loveseat'), 0, { x: 40, y: -9 });
    expect(t.position.x).toBe(4);
    expect(t.position.y).toBe(0);
    const res = resolveRoom(room, catalog);
    const out = resolveCandidate(inst('mfr-loveseat', 5, 0), def('mfr-loveseat'), { kind: 'floor', rotation: 0, position: { x: 5, y: 0, z: 0 } }, res);
    expect(validatePlacement(shape, res, out, new Set()).reason).toBe('bounds');
  });

  it('rotates multi-tile footprints (3)', () => {
    expect(rotatedSize(2, 1, 1)).toEqual({ w: 1, d: 2 });
    const room = addInstances(createRoom('t', 8, 8), [inst('mfr-loveseat', 2, 2, 1)]);
    const r = [...resolveRoom(room, catalog).values()][0];
    expect([r.box.x1 - r.box.x0, r.box.y1 - r.box.y0]).toEqual([1, 2]);
    // round trip local points through every rotation
    for (const rot of [0, 1, 2, 3]) {
      const p = rotateLocalPoint(0.3, 0.8, 2, 1, rot);
      const q = unrotateLocalPoint(p.x, p.y, 2, 1, rot);
      expect(q.x).toBeCloseTo(0.3, 9);
      expect(q.y).toBeCloseTo(0.8, 9);
    }
  });

  it('solid furniture collides, rugs do not block furniture (9)', () => {
    const room = addInstances(createRoom('t', 8, 8), [inst('mfr-rug', 1, 1), inst('mfr-loveseat', 4, 4)]);
    const res = resolveRoom(room, catalog);
    const shape = roomShape(room);
    const onRug = resolveCandidate(inst('mfr-armchair', 0, 0), def('mfr-armchair'), { kind: 'floor', rotation: 0, position: { x: 2, y: 2, z: 0 } }, res);
    expect(validatePlacement(shape, res, onRug, new Set()).ok).toBe(true);
    const onSofa = resolveCandidate(inst('mfr-armchair', 0, 0), def('mfr-armchair'), { kind: 'floor', rotation: 0, position: { x: 5, y: 4, z: 0 } }, res);
    expect(validatePlacement(shape, res, onSofa, new Set()).reason).toBe('collision');
    const rugOnRug = resolveCandidate(inst('mfr-rug', 0, 0), def('mfr-rug'), { kind: 'floor', rotation: 0, position: { x: 2, y: 2, z: 0 } }, res);
    expect(validatePlacement(shape, res, rugOnRug, new Set()).reason).toBe('collision');
  });

  it('wall items go to walls, never to the floor (10)', () => {
    const room = createRoom('t', 8, 8);
    const shape = roomShape(room);
    const res = resolveRoom(room, catalog);
    const p = gridToScreen(4, 4);
    const t = computeDrop({ shape, resolved: res, drawOrder: [], def: def('mfr-painting'), rotation: 0, point: p, exclude: new Set() });
    expect(t?.kind).toBe('wall');
    const hidden = { ...shape, leftWall: false, rightWall: false };
    expect(wallTarget(hidden, def('mfr-painting'), p)).toBeUndefined();
    const onRight = wallTarget(shape, def('mfr-window'), gridToScreen(3, 0.07, 1));
    expect(onRight?.rotation).toBe(0);
    expect(onRight?.position.y).toBe(0);
  });

  it('protruding wall shelves collide with tall furniture below them', () => {
    const room = addInstances(createRoom('t', 8, 8), [inst('mfr-bookcase', 2, 0)]);
    const res = resolveRoom(room, catalog);
    const shelf = resolveCandidate(inst('mfr-wall-shelf', 0, 0), def('mfr-wall-shelf'), { kind: 'wall', rotation: 0, position: { x: 2.5, y: 0, z: 1.2 } }, res);
    expect(validatePlacement(roomShape(room), res, shelf, new Set()).ok).toBe(false);
    const flat = resolveCandidate(inst('mfr-painting', 0, 0), def('mfr-painting'), { kind: 'wall', rotation: 0, position: { x: 2.5, y: 0, z: 1.2 } }, res);
    expect(validatePlacement(roomShape(room), res, flat, new Set()).ok).toBe(true);
  });
});

describe('stacking', () => {
  const table = inst('mfr-long-table', 2, 2, 0);
  const cup = inst('mfr-coffee-cup', 0, 0, 0, { parentInstanceId: table.instanceId, surfaceId: 'top', localPosition: { x: 0.3, y: 0.3 } });
  const room = addInstances(createRoom('t', 8, 8), [table, cup]);

  it('puts small items on the surface height (5)', () => {
    const res = resolveRoom(room, catalog);
    const c = res.get(cup.instanceId)!;
    expect(c.box.z0).toBeCloseTo(def('mfr-long-table').height, 6);
    expect(c.box.x0).toBeCloseTo(2 + 0.3 - 0.1875, 6);
  });

  it('children follow a moved parent (6)', () => {
    const moved = replaceInstance(room, { ...table, position: { x: 5, y: 6, z: 0 } });
    const c = resolveRoom(moved, catalog).get(cup.instanceId)!;
    expect((c.box.x0 + c.box.x1) / 2).toBeCloseTo(5.3, 6);
    expect((c.box.y0 + c.box.y1) / 2).toBeCloseTo(6.3, 6);
  });

  it('children keep their relative spot when the parent rotates (7)', () => {
    const rotated = replaceInstance(room, { ...table, rotation: 1 });
    const res = resolveRoom(rotated, catalog);
    const t = res.get(table.instanceId)!;
    const c = res.get(cup.instanceId)!;
    // local (0.3, 0.3) on a 2x1 table rotated once -> (0.3, 1.7) inside the 1x2 footprint
    expect((c.box.x0 + c.box.x1) / 2 - t.box.x0).toBeCloseTo(0.3, 6);
    expect((c.box.y0 + c.box.y1) / 2 - t.box.y0).toBeCloseTo(1.7, 6);
    const surf = resolvedSurfaces(t)[0];
    expect(c.box.x0 >= surf.rect.x0 - 1e-9 && c.box.y1 <= surf.rect.y1 + 1e-9).toBe(true);
  });

  it('rejects surfaces that do not accept the item (8)', () => {
    const sofa = inst('mfr-loveseat', 0, 5);
    const r2 = addInstances(room, [sofa]);
    const res = resolveRoom(r2, catalog);
    const seat = resolvedSurfaces(res.get(sofa.instanceId)!)[0];
    const t = surfaceTarget(seat, def('mfr-coffee-cup'), 0, { x: 1, y: 5.5 })!;
    const cand = resolveCandidate(inst('mfr-coffee-cup', 0, 0), def('mfr-coffee-cup'), t, res);
    expect(validatePlacement(roomShape(r2), res, cand, new Set()).reason).toBe('surface');
    const pillow = resolveCandidate(inst('mfr-cushion', 0, 0), def('mfr-cushion'), surfaceTarget(seat, def('mfr-cushion'), 0, { x: 1, y: 5.5 })!, res);
    expect(validatePlacement(roomShape(r2), res, pillow, new Set()).ok).toBe(true);
  });

  it('drops onto a table top under the pointer, else onto the floor', () => {
    const res = resolveRoom(room, catalog);
    const shape = roomShape(room);
    const top = gridToScreen(3.5, 2.5, def('mfr-long-table').height);
    const t = computeDrop({ shape, resolved: res, drawOrder: [table.instanceId, cup.instanceId], def: def('mfr-pudding'), rotation: 0, point: top, exclude: new Set() });
    expect(t?.kind).toBe('surface');
    expect(t?.parentInstanceId).toBe(table.instanceId);
    const floor = computeDrop({ shape, resolved: res, drawOrder: [table.instanceId], def: def('mfr-pudding'), rotation: 0, point: gridToScreen(6, 6), exclude: new Set() });
    expect(floor?.kind).toBe('floor');
  });

  it('deleting a parent removes its subtree, duplicates get fresh ids', () => {
    expect(subtreeIds(room, table.instanceId)).toEqual([table.instanceId, cup.instanceId]);
    expect(removeInstances(room, [table.instanceId]).furnitureInstances).toHaveLength(0);
    const copies = cloneSubtree(room, table.instanceId);
    expect(copies[1].parentInstanceId).toBe(copies[0].instanceId);
    expect(copies.every((c) => c.instanceId !== table.instanceId && c.instanceId !== cup.instanceId)).toBe(true);
  });

  it('undo / redo keeps parent links intact (11)', () => {
    const h = new History();
    let cur = room;
    h.push(cur);
    cur = replaceInstance(cur, applyDrop(table, { kind: 'floor', rotation: 1, position: { x: 4, y: 4, z: 0 } }));
    h.push(cur);
    cur = removeInstances(cur, [cup.instanceId]);
    cur = h.undo(cur)!;
    cur = h.undo(cur)!;
    expect(cur).toBe(room);
    cur = h.redo(cur)!;
    const res = resolveRoom(cur, catalog);
    expect(res.get(cup.instanceId)?.parentId).toBe(table.instanceId);
  });
});

describe('depth sorting (4)', () => {
  const box = (id: string, x0: number, y0: number, x1: number, y1: number, z1: number, z0 = 0, ancestors: string[] = []): SortItem => ({ id, box: { x0, y0, z0, x1, y1, z1 }, ancestors });

  it('orders interleaved large furniture back to front', () => {
    // An L-shaped arrangement where naive bottom-y sorting fails:
    // a long sofa along x in front of a tall bookcase that sticks out to the right.
    const order = depthSort([
      box('sofa', 0, 2, 3, 3, 0.9),
      box('bookcase', 3, 0, 4, 2, 1.9),
      box('table', 1, 1, 2, 2, 0.7),
      box('lamp', 3.2, 2.2, 3.7, 2.7, 1.7),
    ]);
    expect(order.indexOf('table')).toBeLessThan(order.indexOf('sofa'));
    expect(order.indexOf('bookcase')).toBeLessThan(order.indexOf('lamp'));
  });

  it('draws stacked items after their parents and before things in front', () => {
    const order = depthSort([
      box('chair', 1, 2, 2, 3, 1),
      box('table', 0, 0, 2, 2, 0.74),
      box('cup', 0.5, 1.5, 0.9, 1.9, 0.95, 0.74, ['table']),
    ]);
    expect(order).toEqual(['table', 'cup', 'chair']);
  });

  it('items inside a shelf that faces away draw before it (its back hides them)', () => {
    const shelf = {
      surfaces: [
        { id: 'middle', rect: { x0: 0.125, y0: 0.125, x1: 0.875, y1: 0.5 }, z: 0.56, accepts: [] },
        { id: 'top', rect: { x0: 0.125, y0: 0.125, x1: 0.875, y1: 0.5 }, z: 1.2, accepts: [] },
      ],
      collisionVolumes: [{ x0: 0, y0: 0, z0: 1.075, x1: 1, y1: 0.5, z1: 1.2 }],
    } as unknown as Parameters<typeof hiddenInside>[0];
    expect(hiddenInside(shelf, 0, 'middle')).toBe(false);
    expect(hiddenInside(shelf, 1, 'middle')).toBe(false);
    expect(hiddenInside(shelf, 2, 'middle')).toBe(true);
    expect(hiddenInside(shelf, 3, 'middle')).toBe(true);
    expect(hiddenInside(shelf, 3, 'top')).toBe(false);
    const order = depthSort([
      box('shelf', 0, 0, 0.5, 1, 1.2),
      { ...box('pudding', 0.1, 0.2, 0.4, 0.5, 0.95, 0.56, ['shelf']), behind: ['shelf'] },
      { ...box('berry', 0.2, 0.3, 0.3, 0.4, 1.0, 0.95, ['pudding', 'shelf']), behind: ['shelf'] },
      box('soda', 0.1, 0.6, 0.35, 0.85, 1.8, 1.2, ['shelf']),
    ]);
    expect(order.indexOf('pudding')).toBeLessThan(order.indexOf('shelf'));
    expect(order.indexOf('pudding')).toBeLessThan(order.indexOf('berry'));
    expect(order.indexOf('berry')).toBeLessThan(order.indexOf('shelf'));
    expect(order.indexOf('shelf')).toBeLessThan(order.indexOf('soda'));
  });

  it('is stable and handles hundreds of items', () => {
    const items: SortItem[] = [];
    for (let i = 0; i < 400; i++) items.push(box(`i${i}`, (i % 20) * 1.2, Math.floor(i / 20) * 1.2, (i % 20) * 1.2 + 1, Math.floor(i / 20) * 1.2 + 1, 1));
    const t0 = performance.now();
    const a = depthSort(items);
    const b = depthSort(items.slice().reverse());
    expect(a).toEqual(b);
    expect(performance.now() - t0).toBeLessThan(1500);
  });
});

describe('seed rooms are valid', () => {
  for (const [name, make] of [['sample', sampleRoom], ['empty', emptyRoom], ['reference', referenceRoom], ['complex', complexRoom], ['sky lab', skyLabRoom]] as const) {
    it(name, () => {
      const room = make();
      expect(validAll(room)).toEqual([]);
      for (const i of room.furnitureInstances) expect(defs.has(i.furnitureId)).toBe(true);
    });
  }
});

describe('definition changes never break rooms (15)', () => {
  it('a missing definition resolves to a placeholder, children stay attached', () => {
    const table = inst('mfr-round-table', 2, 2);
    const cup = inst('mfr-coffee-cup', 0, 0, 0, { parentInstanceId: table.instanceId, surfaceId: 'top', localPosition: { x: 0.5, y: 0.5 } });
    const ghost = inst('removed-from-catalog', 5, 5);
    const room = addInstances(createRoom('t', 8, 8), [table, cup, ghost]);
    const res = resolveRoom(room, catalog);
    expect(res.get(ghost.instanceId)!.missing).toBe(true);
    expect(res.get(ghost.instanceId)!.def.footprint.w).toBeGreaterThan(0);
    expect(res.get(cup.instanceId)!.parentId).toBe(table.instanceId);

    // a parent whose definition disappears: the child still resolves (no crash, no data loss)
    const lostParent = addInstances(createRoom('t', 8, 8), [{ ...table, furnitureId: 'gone' }, cup]);
    const res2 = resolveRoom(lostParent, catalog);
    expect(res2.size).toBe(2);
    expect(lostParent.furnitureInstances.find((i) => i.instanceId === cup.instanceId)!.parentInstanceId).toBe(table.instanceId);
  });
});
