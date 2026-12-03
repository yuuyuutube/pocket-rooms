/**
 * STAGE 4.4c build tools: batch repeat / stairs, eyedropper, height filter. Batch operations are
 * one undo step; copies that do not fit are reported, never placed silently.
 */
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { FurnitureCatalog } from '../src/data/catalog';
import { Studio } from '../src/studio/studio';
import { arrayOffsets, buildArray, defaultStairs, selectionSize, ARRAY_LIMITS } from '../src/engine/array';
import { resolveRoom } from '../src/engine/resolve';
import { addInstances, createRoom } from '../src/model/room';
import type { FurnitureInstance, RoomData, Rotation } from '../src/model/types';
import { MY_FIRST_ROOM } from '../src/content/furniture/my-first-room';
import { BLOCK_STUDIO } from '../src/content/furniture/block-studio';

const defs = new Map([...MY_FIRST_ROOM, ...BLOCK_STUDIO].map((d) => [d.id, d]));
const catalog = { get: (id: string) => defs.get(id) };

const at = (instanceId: string, furnitureId: string, x: number, y: number, z = 0, rotation: Rotation = 0, extra: Partial<FurnitureInstance> = {}): FurnitureInstance => ({
  instanceId, furnitureId, rotation, position: { x, y, z }, ...extra,
});
const on = (instanceId: string, parent: string, furnitureId: string, lx: number, ly: number): FurnitureInstance => ({
  instanceId, furnitureId, rotation: 0, position: { x: 0, y: 0, z: 0 }, parentInstanceId: parent, surfaceId: 'top', localPosition: { x: lx, y: ly },
});

function scene() {
  return addInstances(createRoom('t', 12, 12), [
    at('plate', 'blk-plate', 1, 1, 2),
    at('cube', 'blk-cube', 1, 6, 0),
    at('t', 'mfr-long-table', 6, 6),
    on('cup', 't', 'mfr-coffee-cup', 0.5, 0.5),
    at('p', 'mfr-painting', 3, 0, 1.4, 0),
    at('wall', 'blk-cube', 9, 1, 2),
  ]);
}
const boxes = (room: RoomData) => resolveRoom(room, catalog);

describe('batch offsets', () => {
  it('grid: rows × columns × floors with gaps, either direction, original excluded', () => {
    const size = { w: 1, d: 2, h: 0.5 };
    const o = arrayOffsets({ kind: 'grid', nx: 3, ny: 2, nz: 1, dirX: 1, dirY: -1, gap: 0.25, gapZ: 0 }, size);
    expect(o).toHaveLength(5);
    expect(o).toContainEqual({ x: 2.5, y: 0, z: 0 });
    expect(o).toContainEqual({ x: 0, y: -2.25, z: 0 });
    expect(o).toContainEqual({ x: 1.25, y: -2.25, z: 0 });
    const up = arrayOffsets({ kind: 'grid', nx: 1, ny: 1, nz: 3, dirX: 1, dirY: 1, gap: 0, gapZ: 0.5 }, size);
    expect(up).toEqual([{ x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 2 }]);
    // limits
    const big = arrayOffsets({ kind: 'grid', nx: 99, ny: 99, nz: 99, dirX: 1, dirY: 1, gap: 0, gapZ: 0 }, size);
    expect(big.length).toBe(ARRAY_LIMITS.copies);
  });

  it('stairs: direction, step count, run and rise (down too)', () => {
    const o = arrayOffsets({ kind: 'stairs', dir: 'y-', count: 4, run: 1, rise: 0.25 }, { w: 1, d: 1, h: 0.125 });
    expect(o).toEqual([{ x: 0, y: -1, z: 0.25 }, { x: 0, y: -2, z: 0.5 }, { x: 0, y: -3, z: 0.75 }]);
    const s = defaultStairs({ w: 2, d: 1, h: 0.5 }, 'x+');
    expect(s).toMatchObject({ kind: 'stairs', dir: 'x+', run: 2, rise: 0.5 });
    const down = arrayOffsets({ kind: 'stairs', dir: 'x-', count: 3, run: 0.5, rise: -0.5 }, { w: 1, d: 1, h: 1 });
    expect(down).toEqual([{ x: -0.5, y: 0, z: -0.5 }, { x: -1, y: 0, z: -1 }]);
  });
});

describe('batch building', () => {
  it('ten floating plates in a row keep the exact height (one batch)', () => {
    const room = scene();
    const size = selectionSize(room, catalog, ['plate']);
    expect(size).toMatchObject({ w: 1, d: 1, h: 0.125, z0: 2 });
    const r = buildArray(room, catalog, ['plate'], arrayOffsets({ kind: 'grid', nx: 1, ny: 10, nz: 1, dirX: 1, dirY: 1, gap: 0, gapZ: 0 }, size));
    expect(r.good).toBe(9);
    expect(r.bad).toBe(0);
    const res = boxes(r.room);
    const ys = r.added.map((id) => res.get(id)!.box).map((b) => [b.x0, b.y0, b.z0]);
    expect(ys).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10].map((y) => [1, y, 2]));
    // fresh ids, the original untouched
    expect(new Set(r.added).size).toBe(9);
    expect(r.added).not.toContain('plate');
    expect(res.get('plate')!.box).toMatchObject({ x0: 1, y0: 1, z0: 2 });
  });

  it('copies that leave the room or hit something are reported one by one and left out', () => {
    const room = scene();
    const size = selectionSize(room, catalog, ['plate']);
    // x = 2..13: x 9 hits the raised cube "wall" (z 2..3), x 12 and 13 are outside the room
    const r = buildArray(room, catalog, ['plate'], arrayOffsets({ kind: 'grid', nx: 13, ny: 1, nz: 1, dirX: 1, dirY: 1, gap: 0, gapZ: 0 }, size));
    const bad = r.copies.filter((c) => !c.ok);
    expect(bad.map((c) => c.offset.x)).toEqual([8, 11, 12]);
    expect(bad[0].problems[0].reason).toBe('collision');
    expect(bad[1].problems[0].reason).toBe('bounds');
    expect(r.badBoxes).toHaveLength(3);
    expect(r.room.furnitureInstances).toHaveLength(room.furnitureInstances.length + r.good);
  });

  it('floor furniture cannot be stacked into the air; a table repeats with what it carries', () => {
    const room = scene();
    const size = selectionSize(room, catalog, ['t']);
    const up = buildArray(room, catalog, ['t'], arrayOffsets({ kind: 'grid', nx: 1, ny: 1, nz: 2, dirX: 1, dirY: 1, gap: 0, gapZ: 0 }, size));
    expect(up.good).toBe(0);
    expect(up.copies[0].problems.map((p) => p.reason)).toContain('ground');

    const row = buildArray(room, catalog, ['t'], arrayOffsets({ kind: 'grid', nx: 1, ny: 2, nz: 1, dirX: 1, dirY: -1, gap: 1, gapZ: 0 }, size));
    expect(row.good).toBe(1);
    const copy = row.copies[0];
    const [tableId, cupId] = copy.ids;
    const cup = row.room.furnitureInstances.find((i) => i.instanceId === cupId)!;
    expect(cup.parentInstanceId).toBe(tableId);
    const res = boxes(row.room);
    expect(res.get(cupId)!.box.z0).toBeCloseTo(res.get('cup')!.box.z0);
    expect(res.get(cupId)!.box.y0 - res.get('cup')!.box.y0).toBeCloseTo(copy.offset.y);
  });

  it('wall items repeat only along their own wall', () => {
    const room = scene();
    const size = selectionSize(room, catalog, ['p']);
    const along = buildArray(room, catalog, ['p'], [{ x: size.w + 0.5, y: 0, z: 0 }]);
    expect(along.good).toBe(1);
    const off = buildArray(room, catalog, ['p'], [{ x: 0, y: 2, z: 0 }]);
    expect(off.good).toBe(0);
    expect(off.copies[0].problems[0].reason).toBe('wall');
  });

  it('stairs from a cube climb with the given rise and stop at the room edge', () => {
    const room = scene();
    const size = selectionSize(room, catalog, ['cube']);
    const spec = { kind: 'stairs' as const, dir: 'x+' as const, count: 4, run: 1, rise: 1 };
    const r = buildArray(room, catalog, ['cube'], arrayOffsets(spec, size));
    expect(r.good).toBe(3);
    const res = boxes(r.room);
    expect(r.added.map((id) => [res.get(id)!.box.x0, res.get(id)!.box.z0])).toEqual([[2, 1], [3, 2], [4, 3]]);
    // a stair that turns back into itself collides with its own earlier steps
    const self = buildArray(room, catalog, ['cube'], [{ x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }]);
    expect(self.good).toBe(1);
    expect(self.copies[1].problems[0].reason).toBe('collision');
    // going down below the floor is refused
    const down = buildArray(room, catalog, ['plate'], arrayOffsets({ kind: 'stairs', dir: 'y+', count: 20, run: 0.5, rise: -0.25 }, selectionSize(room, catalog, ['plate'])));
    expect(down.copies.some((c) => !c.ok)).toBe(true);
    expect(down.copies.filter((c) => c.ok).every((c) => c.offset.z >= -2)).toBe(true);
  });
});

/** Studio with a headless scene whose picks the test controls. */
function makeStudio(room = scene()) {
  (globalThis as { window?: unknown }).window ??= globalThis;
  let hits: string[] = [];
  const view = { update() {}, fit() {}, order: [] as string[], pick: () => hits[0], pickAll: () => hits, instanceClientRect: () => undefined };
  const studio = new Studio(new FurnitureCatalog(), view as never, { confirm: async () => true, toast: () => {} }, room);
  const click = (ids: string[]) => {
    hits = ids;
    studio.pointerDown({ x: 0, y: 0 }, { touch: false });
    studio.pointerUp({ x: 0, y: 0 }, { touch: false });
  };
  return { studio, click, setHits: (ids: string[]) => { hits = ids; } };
}

describe('build tools in the studio', () => {
  it('eyedropper: same furniture, colour and facing; a floating block sets the fixed height', () => {
    const room = scene();
    room.furnitureInstances = room.furnitureInstances.map((i) => (i.instanceId === 'plate' ? { ...i, rotation: 1 as Rotation } : i));
    const { studio, click } = makeStudio(room);
    studio.togglePick();
    expect(studio.state.tool.kind).toBe('pick');
    click(['plate']);
    const t = studio.state.tool;
    expect(t).toMatchObject({ kind: 'place', defId: 'blk-plate' });
    expect(studio.state.heightAuto).toBe(false);
    expect(studio.state.buildZ).toBe(2);
    // a grounded item keeps auto height
    studio.togglePick();
    click(['cube']);
    expect(studio.state.tool).toMatchObject({ kind: 'place', defId: 'blk-cube' });
    expect(studio.state.heightAuto).toBe(true);
    // nothing under the pointer: the tool stays
    studio.togglePick();
    click([]);
    expect(studio.state.tool.kind).toBe('pick');
    studio.escape();
    expect(studio.state.tool.kind).toBe('select');
  });

  it('batch: preview, then one undo step for every copy; Esc places nothing', () => {
    const { studio, click } = makeStudio();
    const before = studio.state.room;
    click(['plate']);
    studio.startArray('grid');
    expect(studio.state.array).toMatchObject({ good: 3, bad: 0 });
    expect(studio.state.room).toBe(before);
    // pointer input only pans while the preview is open
    expect(studio.pointerDown({ x: 0, y: 0 }, { touch: false })).toBe('pan');
    studio.escape();
    expect(studio.state.array).toBeNull();
    expect(studio.state.room).toBe(before);

    click(['plate']);
    studio.startArray('grid');
    studio.setArray({ kind: 'grid', nx: 5, ny: 2, nz: 1, dirX: 1, dirY: 1, gap: 0, gapZ: 0 });
    expect(studio.state.array!.good).toBe(9);
    studio.applyArray();
    expect(studio.state.room.furnitureInstances).toHaveLength(before.furnitureInstances.length + 9);
    expect(studio.state.group).toHaveLength(10);
    studio.undo();
    expect(studio.state.room.furnitureInstances).toEqual(before.furnitureInstances);
  });

  it('batch with copies that do not fit: refused until the player chooses to skip them', () => {
    const { studio, click } = makeStudio();
    const n = studio.state.room.furnitureInstances.length;
    click(['plate']);
    studio.startArray('grid');
    studio.setArray({ kind: 'grid', nx: 13, ny: 1, nz: 1, dirX: 1, dirY: 1, gap: 0, gapZ: 0 });
    const a = studio.state.array!;
    expect(a.bad).toBe(3);
    expect(a.reasons.map((r) => r.reason).sort()).toEqual(['bounds', 'collision']);
    expect(a.reasons[0].name).toBeTruthy();
    const bump = studio.state.bump;
    studio.applyArray(false);
    expect(studio.state.bump).toBe(bump + 1);
    expect(studio.state.room.furnitureInstances).toHaveLength(n);
    studio.applyArray(true);
    expect(studio.state.room.furnitureInstances).toHaveLength(n + 9);
  });

  it('stairs from the selection', () => {
    const { studio, click } = makeStudio();
    click(['cube']);
    studio.startArray('stairs');
    expect(studio.state.array!.spec).toMatchObject({ kind: 'stairs', dir: 'x+', run: 1, rise: 1 });
    studio.applyArray();
    const res = studio.resolved();
    const zs = studio.state.room.furnitureInstances.filter((i) => i.furnitureId === 'blk-cube' && i.instanceId !== 'wall').map((i) => res.get(i.instanceId)!.box.z0).sort();
    expect(zs).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('height filter: hide above, single layer (others locked), hide a layer; never saved', () => {
    const { studio, click, setHits } = makeStudio();
    click(['wall']);
    expect(studio.state.selection).toBe('wall');
    studio.setLayer({ mode: 'above', z: 1 });
    let sets = studio.layerSets();
    expect([...sets.hidden].sort()).toEqual(['p', 'plate', 'wall']);
    // hidden items leave the selection and cannot be picked
    expect(studio.state.selection).toBeNull();
    click(['wall', 'cube']);
    expect(studio.state.selection).toBe('cube');

    studio.setLayer({ mode: 'only', z: 2 });
    sets = studio.layerSets();
    expect(sets.hidden.size).toBe(0);
    expect([...sets.dimmed].sort()).toEqual(['cube', 'cup', 'p', 't']);
    // the cup belongs to the table's level (0), not its own height
    expect(studio.state.buildZ).toBe(2);
    expect(studio.state.selection).toBeNull();
    setHits(['t', 'plate']);
    studio.selectAll();
    expect(studio.selectionIds().sort()).toEqual(['plate', 'wall']);

    studio.setLayer({ mode: 'hide', z: 0 });
    expect([...studio.layerSets().hidden].sort()).toEqual(['cube', 'cup', 't']);
    studio.stepLayer(1);
    expect(studio.state.layer!.z).toBe(studio.state.zSnap);
    studio.setLayer(null);
    expect(studio.layerSets().locked.size).toBe(0);
    expect(studio.state.canUndo).toBe(false);
  });
});
