/**
 * STAGE 4.4 group operations: move / rotate / raise / duplicate a selection as one unit.
 */
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { gridToScreen } from '../src/engine/iso';
import { FurnitureCatalog } from '../src/data/catalog';
import { Studio } from '../src/studio/studio';
import { closureOf, cloneSelection, duplicateGroup, rootsOf, transformGroup, validateMoved } from '../src/engine/group';
import { resolveRoom } from '../src/engine/resolve';
import { addInstances, createRoom } from '../src/model/room';
import type { FurnitureInstance, Rotation } from '../src/model/types';
import { MY_FIRST_ROOM } from '../src/content/furniture/my-first-room';
import { BLOCK_STUDIO } from '../src/content/furniture/block-studio';

const defs = new Map([...MY_FIRST_ROOM, ...BLOCK_STUDIO].map((d) => [d.id, d]));
const catalog = { get: (id: string) => defs.get(id) };

const at = (instanceId: string, furnitureId: string, x: number, y: number, z = 0, rotation: Rotation = 0, extra: Partial<FurnitureInstance> = {}): FurnitureInstance => ({
  instanceId, furnitureId, rotation, position: { x, y, z }, ...extra,
});
const on = (instanceId: string, parent: string, furnitureId: string, lx: number, ly: number, surfaceId = 'top'): FurnitureInstance => ({
  instanceId, furnitureId, rotation: 0, position: { x: 0, y: 0, z: 0 }, parentInstanceId: parent, surfaceId, localPosition: { x: lx, y: ly },
});

function scene() {
  return addInstances(createRoom('t', 10, 10), [
    at('a', 'blk-cube', 1, 1, 0),
    at('b', 'blk-cube', 2, 1, 1.5),
    at('c', 'blk-plate', 2, 2, 3),
    at('t', 'mfr-long-table', 5, 5),
    on('cup', 't', 'mfr-coffee-cup', 0.5, 0.5),
    at('p', 'mfr-painting', 3, 0, 1.4, 0),
    at('x', 'blk-cube', 8, 1, 0),
  ]);
}
const box = (room: ReturnType<typeof scene>, id: string) => resolveRoom(room, catalog).get(id)!.box;

describe('group operations', () => {
  it('closure includes carried items; roots skip selected children', () => {
    const room = scene();
    const c = closureOf(room, ['t']);
    expect([...c].sort()).toEqual(['cup', 't']);
    expect(rootsOf(room, closureOf(room, ['t', 'cup'])).map((i) => i.instanceId)).toEqual(['t']);
    expect(closureOf(room, ['nope']).size).toBe(0);
  });

  it('moves the group keeping every relative offset and every height', () => {
    const room = scene();
    const r = transformGroup(room, catalog, ['a', 'b', 'c'], { dx: 3, dy: 4 });
    expect(r.ok).toBe(true);
    expect(box(r.room, 'a')).toMatchObject({ x0: 4, y0: 5, z0: 0 });
    expect(box(r.room, 'b')).toMatchObject({ x0: 5, y0: 5, z0: 1.5 });
    expect(box(r.room, 'c')).toMatchObject({ x0: 5, y0: 6, z0: 3 });
    // untouched items stay
    expect(box(r.room, 'x')).toEqual(box(room, 'x'));
  });

  it('carried items ride along with their parent', () => {
    const room = scene();
    const before = box(room, 'cup');
    const r = transformGroup(room, catalog, ['t'], { dx: -2, dy: 1 });
    expect(r.ok).toBe(true);
    const after = box(r.room, 'cup');
    expect(after.x0 - before.x0).toBeCloseTo(-2);
    expect(after.y0 - before.y0).toBeCloseTo(1);
    expect(after.z0).toBeCloseTo(before.z0);
    expect(r.room.furnitureInstances.find((i) => i.instanceId === 'cup')!.parentInstanceId).toBe('t');
  });

  it('rotates the group in place: same min corner, relative layout turned, heights kept', () => {
    const room = scene();
    const r = transformGroup(room, catalog, ['a', 'b', 'c'], { turns: 1 });
    expect(r.ok).toBe(true);
    const boxes = ['a', 'b', 'c'].map((id) => box(r.room, id));
    expect(Math.min(...boxes.map((b) => b.x0))).toBe(1);
    expect(Math.min(...boxes.map((b) => b.y0))).toBe(1);
    expect(boxes.map((b) => b.z0)).toEqual([0, 1.5, 3]);
    // a and b were side by side along x: now along y
    expect(box(r.room, 'a').x0).toBe(box(r.room, 'b').x0);
    expect(box(r.room, 'a').y0).not.toBe(box(r.room, 'b').y0);
    // four turns = identity
    let cur = room;
    for (let i = 0; i < 4; i++) cur = transformGroup(cur, catalog, ['a', 'b', 'c'], { turns: 1 }).room;
    for (const id of ['a', 'b', 'c']) expect(box(cur, id)).toEqual(box(room, id));
  });

  it('rotating a table turns what it carries with it', () => {
    const room = scene();
    const r = transformGroup(room, catalog, ['t'], { turns: 1 });
    expect(r.ok).toBe(true);
    const t = box(r.room, 't');
    expect(t.x1 - t.x0).toBe(1);
    expect(t.y1 - t.y0).toBe(2);
    const cup = box(r.room, 'cup');
    expect(cup.x0).toBeGreaterThanOrEqual(t.x0);
    expect(cup.y1).toBeLessThanOrEqual(t.y1 + 1e-9);
  });

  it('raises free items but refuses to lift floor furniture into the air', () => {
    const room = scene();
    const up = transformGroup(room, catalog, ['a', 'b'], { dz: 0.5 });
    expect(up.ok).toBe(true);
    expect(box(up.room, 'b').z0).toBe(2);
    const bad = transformGroup(room, catalog, ['a', 't'], { dz: 0.5 });
    expect(bad.ok).toBe(false);
    expect(bad.problems).toContainEqual({ id: 't', reason: 'ground' });
    const under = transformGroup(room, catalog, ['a'], { dz: -1 });
    expect(under.ok).toBe(false);
    expect(under.problems[0].reason).toBe('height');
  });

  it('reports collisions per item and never half-applies', () => {
    const room = scene();
    const r = transformGroup(room, catalog, ['a'], { dx: 7 });
    expect(r.ok).toBe(false);
    expect(r.problems).toEqual([{ id: 'a', reason: 'collision' }]);
    expect(room.furnitureInstances.find((i) => i.instanceId === 'a')!.position.x).toBe(1);
    const out = transformGroup(room, catalog, ['a', 'b'], { dx: -2 });
    expect(out.ok).toBe(false);
    expect(out.problems.map((p) => p.reason)).toContain('bounds');
  });

  it('a carried item selected without its parent only slides on the surface', () => {
    const room = scene();
    const ok = transformGroup(room, catalog, ['cup'], { dx: 1 });
    expect(ok.ok).toBe(true);
    expect(ok.room.furnitureInstances.find((i) => i.instanceId === 'cup')!.parentInstanceId).toBe('t');
    expect(transformGroup(room, catalog, ['cup'], { dx: 3 }).problems[0].reason).toBe('surface');
    expect(transformGroup(room, catalog, ['cup'], { dz: 1 }).problems[0].reason).toBe('surface');
  });

  it('wall items move along their wall but do not turn with the group', () => {
    const room = scene();
    const r = transformGroup(room, catalog, ['p'], { dx: 1, dz: 0.25 });
    expect(r.ok).toBe(true);
    expect(box(r.room, 'p')).toMatchObject({ x0: 4, y0: 0 });
    expect(box(r.room, 'p').z0).toBeCloseTo(1.65);
    expect(transformGroup(room, catalog, ['p', 'a'], { turns: 1 }).problems).toContainEqual({ id: 'p', reason: 'wall' });
  });

  it('duplicates with new ids, remapped links and groups, at a legal spot', () => {
    const room = scene();
    room.furnitureInstances = room.furnitureInstances.map((i) => (['t', 'a'].includes(i.instanceId) ? { ...i, groupId: 'g1' } : i));
    const copies = cloneSelection(room, ['t', 'a']);
    expect(copies).toHaveLength(3);
    const ids = new Set(copies.map((c) => c.instanceId));
    expect(['t', 'a', 'cup'].some((id) => ids.has(id))).toBe(false);
    const cup = copies.find((c) => c.furnitureId === 'mfr-coffee-cup')!;
    expect(ids.has(cup.parentInstanceId!)).toBe(true);
    const g = copies.find((c) => c.furnitureId === 'mfr-long-table')!.groupId;
    expect(g).toBeTruthy();
    expect(g).not.toBe('g1');
    expect(copies.find((c) => c.furnitureId === 'blk-cube')!.groupId).toBe(g);

    const dup = duplicateGroup(room, catalog, ['a', 'b', 'c'])!;
    expect(dup.ids).toHaveLength(3);
    expect(dup.room.furnitureInstances).toHaveLength(room.furnitureInstances.length + 3);
    expect(validateMoved(dup.room, catalog, new Set(dup.room.furnitureInstances.map((i) => i.instanceId)))).toEqual([]);
    const zs = dup.ids.map((id) => box(dup.room, id).z0).sort();
    expect(zs).toEqual([0, 1.5, 3]);
  });
});

/** Studio with a headless scene whose picks the test controls. */
function makeStudio(room = scene()) {
  (globalThis as { window?: unknown }).window ??= globalThis;
  let hits: string[] = [];
  const view = {
    update() {}, fit() {}, order: [] as string[], pick: () => hits[0], pickAll: () => hits, instanceClientRect: () => undefined,
  };
  const toasts: string[] = [];
  const studio = new Studio(new FurnitureCatalog(), view as never, { confirm: async () => true, toast: (m: string) => toasts.push(m) }, room);
  const click = (ids: string[], shift = false, at = { x: 0, y: 0 }) => {
    hits = ids;
    studio.pointerDown(at, { touch: false, shift });
    studio.pointerUp(at, { touch: false });
  };
  const drag = (ids: string[], from: { x: number; y: number }, to: { x: number; y: number }, shift = false) => {
    hits = ids;
    studio.pointerDown(from, { touch: false, shift });
    studio.pointerMove({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, 50);
    studio.pointerMove(to, 100);
    studio.pointerUp(to, { touch: false });
  };
  return { studio, click, drag, toasts };
}
const pos = (studio: Studio, id: string) => studio.state.room.furnitureInstances.find((i) => i.instanceId === id)!.position;

describe('multi-selection in the studio', () => {
  it('shift-click adds and removes; a plain click picks one', () => {
    const { studio, click } = makeStudio();
    click(['a']);
    expect(studio.state.selection).toBe('a');
    click(['b'], true);
    expect(studio.state.selection).toBeNull();
    expect(studio.state.group).toEqual(['a', 'b']);
    click(['c'], true);
    expect(studio.state.group).toEqual(['a', 'b', 'c']);
    click(['b'], true);
    expect(studio.state.group).toEqual(['a', 'c']);
    click(['a'], true);
    expect(studio.state.selection).toBe('c');
    expect(studio.state.group).toEqual([]);
    click(['b'], true);
    click(['b']);
    expect(studio.state.selection).toBe('b');
    expect(studio.state.group).toEqual([]);
    studio.escape();
    expect(studio.selectionIds()).toEqual([]);
  });

  it('box select (screen projection and floor position), additive with shift', () => {
    const { studio, drag } = makeStudio();
    // a box around cubes a (1,1) and b (2,1) on screen, generous in height
    const p0 = gridToScreen(1, 1, 0), p1 = gridToScreen(3, 2, 0);
    const lo = { x: Math.min(p0.x, p1.x, gridToScreen(1, 2, 0).x) - 60, y: p0.y - 260 };
    const hi = { x: Math.max(p0.x, p1.x, gridToScreen(3, 1, 0).x) + 2, y: p1.y + 4 };
    drag([], lo, hi, true);
    expect(studio.state.group.sort()).toEqual(['a', 'b', 'c']);
    // floor mode: only floor positions count
    studio.select(null);
    studio.setMarqueeMode('ground');
    const g = gridToScreen(1.5, 1.5, 0);
    drag([], { x: g.x - 5, y: g.y - 5 }, { x: g.x + 5, y: g.y + 5 }, true);
    expect(studio.state.selection).toBe('a');
    // additive: keeps what was selected
    const t = gridToScreen(6, 5.5, 0);
    drag([], { x: t.x - 5, y: t.y - 5 }, { x: t.x + 5, y: t.y + 5 }, true);
    expect(studio.state.group.sort()).toEqual(['a', 't']);
  });

  it('touch box-select mode: taps toggle without Shift', () => {
    const { studio, click } = makeStudio();
    studio.setBoxSelect(true);
    click(['a']);
    click(['x']);
    expect(studio.state.group).toEqual(['a', 'x']);
    studio.setBoxSelect(false);
  });

  it('dragging a multi-selection moves all of it in one undo step', () => {
    const { studio, click, drag } = makeStudio();
    click(['a']);
    click(['b'], true);
    click(['c'], true);
    const from = gridToScreen(1.5, 1.5, 0), to = gridToScreen(4.5, 5.5, 0);
    drag(['a'], from, to);
    expect(pos(studio, 'a')).toEqual({ x: 4, y: 5, z: 0 });
    expect(pos(studio, 'b')).toEqual({ x: 5, y: 5, z: 1.5 });
    expect(pos(studio, 'c')).toEqual({ x: 5, y: 6, z: 3 });
    expect(studio.state.group).toEqual(['a', 'b', 'c']);
    studio.undo();
    expect(pos(studio, 'a')).toEqual({ x: 1, y: 1, z: 0 });
    expect(pos(studio, 'c')).toEqual({ x: 2, y: 2, z: 3 });
    expect(studio.state.canUndo).toBe(false);
  });

  it('an illegal group drag commits nothing and says which item and why', () => {
    const { studio, click, drag, toasts } = makeStudio();
    click(['a']);
    click(['b'], true);
    const from = gridToScreen(1.5, 1.5, 0), to = gridToScreen(8.5, 1.5, 0);
    drag(['a'], from, to);
    expect(pos(studio, 'a')).toEqual({ x: 1, y: 1, z: 0 });
    expect(studio.state.canUndo).toBe(false);
    expect(toasts.at(-1)).toMatch(/方塊.*重疊/);
  });

  it('rotate / raise / duplicate / delete act on the whole selection', async () => {
    const { studio, click } = makeStudio();
    click(['a']);
    click(['b'], true);
    studio.rotateSelected();
    expect(pos(studio, 'a')).toEqual({ x: 1, y: 2, z: 0 });
    expect(pos(studio, 'b')).toEqual({ x: 1, y: 1, z: 1.5 });
    studio.nudgeHeight(1);
    expect(pos(studio, 'b').z).toBe(1.5 + studio.state.zSnap);
    const n = studio.state.room.furnitureInstances.length;
    studio.duplicateSelected();
    expect(studio.state.room.furnitureInstances).toHaveLength(n + 2);
    expect(studio.state.group).toHaveLength(2);
    expect(studio.state.group).not.toContain('a');
    await studio.deleteSelected();
    expect(studio.state.room.furnitureInstances).toHaveLength(n);
    for (let i = 0; i < 4; i++) studio.undo();
    expect(pos(studio, 'a')).toEqual({ x: 1, y: 1, z: 0 });
    expect(pos(studio, 'b')).toEqual({ x: 2, y: 1, z: 1.5 });
  });

  it('a player group selects as one and can be entered and ungrouped', () => {
    const { studio, click } = makeStudio();
    click(['a']);
    click(['t'], true);
    studio.makeGroup();
    const g = studio.selectionGroupId();
    expect(g).toBeTruthy();
    expect(studio.state.room.furnitureInstances.filter((i) => i.groupId === g).map((i) => i.instanceId).sort()).toEqual(['a', 't']);
    studio.select(null);
    click(['a']);
    expect(studio.state.group.sort()).toEqual(['a', 't']);
    // a second click inside picks just that item
    click(['a']);
    expect(studio.state.selection).toBe('a');
    click(['t']);
    expect(studio.state.group.sort()).toEqual(['a', 't']);
    studio.ungroup();
    expect(studio.state.room.furnitureInstances.some((i) => i.groupId)).toBe(false);
    studio.undo();
    expect(studio.state.room.furnitureInstances.filter((i) => i.groupId).length).toBe(2);
  });

  it('select helpers: same furniture, same height, with what it carries', () => {
    const { studio, click } = makeStudio();
    click(['a']);
    studio.selectSameType();
    expect(studio.state.group.sort()).toEqual(['a', 'b', 'x']);
    click(['x']);
    studio.selectSameHeight();
    expect(studio.state.group.sort()).toEqual(['a', 't', 'x']);
    click(['t']);
    studio.selectWithChildren();
    expect(studio.state.group.sort()).toEqual(['cup', 't']);
  });
});
