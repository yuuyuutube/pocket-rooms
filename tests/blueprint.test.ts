/**
 * STAGE 4.4 BLUEPRINT: capture, rotate, place (with validation), data sanitizing.
 */
import { describe, expect, it } from 'vitest';
import {
  anchorFor, captureBlueprint, externalSupports, placeBlueprint, rotateBlueprint, supportedRotations, withSupports,
} from '../src/engine/blueprint';
import { resolveRoom } from '../src/engine/resolve';
import { addInstances, createRoom } from '../src/model/room';
import { sanitizeBlueprint, type Blueprint } from '../src/model/blueprint';
import type { FurnitureInstance, Rotation } from '../src/model/types';
import { MY_FIRST_ROOM } from '../src/content/furniture/my-first-room';
import { BLOCK_STUDIO } from '../src/content/furniture/block-studio';

const defs = new Map([...MY_FIRST_ROOM, ...BLOCK_STUDIO].map((d) => [d.id, d]));
const catalog = { get: (id: string) => defs.get(id), isBuiltIn: (id: string) => defs.has(id) };

const at = (instanceId: string, furnitureId: string, x: number, y: number, z = 0, rotation: Rotation = 0): FurnitureInstance => ({
  instanceId, furnitureId, rotation, position: { x, y, z },
});
const on = (instanceId: string, parent: string, furnitureId: string, lx: number, ly: number): FurnitureInstance => ({
  instanceId, furnitureId, rotation: 0, position: { x: 0, y: 0, z: 0 }, parentInstanceId: parent, surfaceId: 'top', localPosition: { x: lx, y: ly },
});
const room0 = () => addInstances(createRoom('t', 12, 12), [
  at('a', 'blk-cube', 1, 1, 0),
  at('b', 'blk-cube', 2, 1, 1.5),
  at('c', 'blk-plate', 2, 2, 3),
  at('t', 'mfr-long-table', 5, 5),
  on('cup', 't', 'mfr-coffee-cup', 0.5, 0.5),
  at('p', 'mfr-painting', 3, 0, 1.4, 0),
]);
const capture = (ids: string[], origin?: Blueprint['origin']) => {
  const r = captureBlueprint(room0(), catalog, ids, { name: 'x', origin, now: 1 });
  if (!r.ok) throw new Error(r.reason);
  return r.blueprint;
};
const boxesOf = (room: ReturnType<typeof room0>, ids: string[]) => {
  const res = resolveRoom(room, catalog);
  return ids.map((id) => res.get(id)!.box);
};

describe('blueprint capture', () => {
  it('stores roots relative to the bounds and carried items by link', () => {
    const bp = capture(['a', 'b', 'c', 't']);
    expect(bp.items).toHaveLength(5);
    expect(bp.bounds).toEqual({ w: 6, d: 5, h: 3.125 });
    const pos = Object.fromEntries(bp.items.map((i) => [i.furnitureId + (i.parentKey ? '^' : '') + i.position.z, i.position]));
    expect(pos['blk-cube0']).toEqual({ x: 0, y: 0, z: 0 });
    expect(pos['blk-cube1.5']).toEqual({ x: 1, y: 0, z: 1.5 });
    expect(pos['blk-plate3']).toEqual({ x: 1, y: 1, z: 3 });
    const cup = bp.items.find((i) => i.furnitureId === 'mfr-coffee-cup')!;
    const table = bp.items.find((i) => i.furnitureId === 'mfr-long-table')!;
    expect(cup.parentKey).toBe(table.key);
    expect(cup.localPosition).toEqual({ x: 0.5, y: 0.5 });
    expect(bp.dependencies.map((d) => d.furnitureId).sort()).toEqual(['blk-cube', 'blk-plate', 'mfr-coffee-cup', 'mfr-long-table']);
    expect(bp.dependencies.every((d) => d.builtIn)).toBe(true);
    expect(bp.rotations).toEqual([0, 1, 2, 3]);
  });

  it('never silently floats an item whose support is not selected (§9.6)', () => {
    const room = room0();
    expect(externalSupports(room, catalog, ['cup'])).toEqual([{ id: 'cup', parentId: 't', canFloat: false }]);
    expect(captureBlueprint(room, catalog, ['cup'], { name: 'x' })).toMatchObject({ ok: false, reason: 'support', ids: ['cup'] });
    expect(captureBlueprint(room, catalog, ['cup'], { name: 'x' }, { detach: true })).toMatchObject({ ok: false, reason: 'cannot-float' });
    const both = captureBlueprint(room, catalog, withSupports(room, ['cup']), { name: 'x' });
    expect(both.ok && both.blueprint.items.length).toBe(2);
  });

  it('wall items lock the blueprint to its facing', () => {
    const bp = capture(['a', 'p']);
    expect(bp.rotations).toEqual([0]);
  });

  it('anchors: lowest corner, centre, a reference item, custom', () => {
    const bp = capture(['a', 'b', 'c']);
    expect(anchorFor(bp, catalog, { kind: 'min' })).toEqual({ x: 0, y: 0, z: 0 });
    expect(anchorFor(bp, catalog, { kind: 'center' })).toEqual({ x: 1, y: 1, z: 0 });
    const keyOfB = bp.items.find((i) => i.position.z === 1.5)!.key;
    expect(anchorFor(bp, catalog, { kind: 'item', key: keyOfB })).toEqual({ x: 1, y: 0, z: 1.5 });
    expect(anchorFor(bp, catalog, { kind: 'custom', x: 0.5, y: 2, z: 1 })).toEqual({ x: 0.5, y: 2, z: 1 });
  });
});

describe('blueprint placement', () => {
  it('places every item with fresh ids and the exact relative layout, heights included', () => {
    const bp = capture(['a', 'b', 'c', 't']);
    const empty = createRoom('e', 12, 12);
    const r = placeBlueprint(bp, catalog, empty, { x: 4, y: 6, z: 0 });
    expect(r.ok).toBe(true);
    expect(r.ids).toHaveLength(5);
    expect(new Set(r.ids).size).toBe(5);
    expect(r.ids.some((id) => ['a', 'b', 'c', 't', 'cup'].includes(id))).toBe(false);
    const src = boxesOf(room0(), ['a', 'b', 'c', 't', 'cup']);
    const dst = boxesOf(r.room, r.ids);
    const dx = dst[0].x0 - src[0].x0, dy = dst[0].y0 - src[0].y0;
    expect([dx, dy]).toEqual([3, 5]);
    src.forEach((b, i) => {
      expect(dst[i].x0 - b.x0).toBeCloseTo(dx);
      expect(dst[i].y0 - b.y0).toBeCloseTo(dy);
      expect(dst[i].z0).toBeCloseTo(b.z0);
    });
    // placing again makes another independent copy
    const again = placeBlueprint(bp, catalog, r.room, { x: 4, y: 0, z: 0 });
    expect(again.ok).toBe(true);
    expect(again.ids.some((id) => r.ids.includes(id))).toBe(false);
  });

  it('turns the whole layout; four turns give the same blueprint back', () => {
    const bp = capture(['a', 'b', 'c', 't']);
    const once = rotateBlueprint(bp, catalog, 1);
    expect(once.bounds).toEqual({ w: 5, d: 6, h: 3.125 });
    let cur = bp;
    for (let i = 0; i < 4; i++) cur = rotateBlueprint(cur, catalog, 1);
    expect(cur.items).toEqual(bp.items);
    expect(cur.anchor).toEqual(bp.anchor);
    // the anchor (lowest corner) turns with the layout, so the preview stays under the pointer
    expect(once.anchor).toEqual({ x: 0, y: 6, z: 0 });
    const r = placeBlueprint(bp, catalog, createRoom('e', 12, 12), { x: 1, y: 7, z: 0 }, { turns: 1 });
    expect(r.ok).toBe(true);
    const [a, b] = boxesOf(r.room, r.ids.slice(0, 2));
    // side by side along x became side by side along y, heights kept
    expect(a.x0).toBe(b.x0);
    expect(Math.abs(a.y0 - b.y0)).toBe(1);
    expect([a.z0, b.z0]).toEqual([0, 1.5]);
    const table = resolveRoom(r.room, catalog).get(r.ids[3])!;
    expect(table.absRot).toBe(1);
  });

  it('reports every illegal item with its reason and is never partially placed', () => {
    const bp = capture(['a', 'b', 't']);
    const busy = addInstances(createRoom('e', 12, 12), [at('z', 'blk-cube', 1, 1, 0)]);
    const r = placeBlueprint(bp, catalog, busy, { x: 1, y: 1, z: 0 });
    expect(r.ok).toBe(false);
    expect(r.problems).toEqual([{ id: r.ids[0], reason: 'collision' }]);
    const high = placeBlueprint(bp, catalog, createRoom('e', 12, 12), { x: 1, y: 1, z: 2 });
    expect(high.problems).toContainEqual({ id: r.ids.length ? high.ids[2] : '', reason: 'ground' });
    const out = placeBlueprint(bp, catalog, createRoom('e', 4, 4), { x: 1, y: 1, z: 0 });
    expect(out.problems.map((p) => p.reason)).toContain('bounds');
    const wall = capture(['p', 'a']);
    const off = placeBlueprint(wall, catalog, createRoom('e', 12, 12), { x: 2, y: 3, z: 0 });
    expect(off.problems.map((p) => p.reason)).toContain('wall');
    const okWall = placeBlueprint(wall, catalog, createRoom('e', 12, 12), { x: 6, y: 0, z: 0 });
    expect(okWall.ok).toBe(true);
    expect(placeBlueprint(wall, catalog, createRoom('e', 12, 12), { x: 6, y: 0, z: 0 }, { turns: 1 }).problems[0].reason).toBe('rotation');
    const missing = placeBlueprint({ ...bp, items: bp.items.map((i, n) => (n === 0 ? { ...i, furnitureId: 'gone' } : i)) }, catalog, createRoom('e', 12, 12), { x: 1, y: 1, z: 0 });
    expect(missing.problems[0]).toEqual({ id: missing.ids[0], reason: 'missing' });
  });

  it('the anchor lands where it is placed', () => {
    const bp = capture(['a', 'b', 'c'], { kind: 'center' });
    expect(bp.anchor).toEqual({ x: 1, y: 1, z: 0 });
    const r = placeBlueprint(bp, catalog, createRoom('e', 12, 12), { x: 6, y: 6, z: 0 });
    expect(boxesOf(r.room, [r.ids[0]])[0]).toMatchObject({ x0: 5, y0: 5, z0: 0 });
  });

  it('free-floating blueprints keep heights and can be lifted as a whole', () => {
    const bp = capture(['b', 'c']);
    expect(bp.items.map((i) => i.position.z)).toEqual([0, 1.5]);
    const r = placeBlueprint(bp, catalog, createRoom('e', 12, 12), { x: 2, y: 2, z: 4 });
    expect(r.ok).toBe(true);
    expect(boxesOf(r.room, r.ids).map((b) => b.z0)).toEqual([4, 5.5]);
    expect(supportedRotations(bp, catalog)).toEqual([0, 1, 2, 3]);
  });
});

describe('blueprint data', () => {
  it('round-trips through JSON and sanitizing unchanged', () => {
    const bp = capture(['a', 'b', 'c', 't'], { kind: 'center' });
    bp.tags = ['咖啡', '桌'];
    bp.description = '測試';
    expect(sanitizeBlueprint(JSON.parse(JSON.stringify(bp)))).toEqual(bp);
  });

  it('repairs broken links and cycles, rejects junk and newer formats', () => {
    const bp = capture(['a', 't']);
    const raw = JSON.parse(JSON.stringify(bp));
    raw.items.push({ key: 'x1', furnitureId: 'blk-cube', rotation: 9, position: { x: 'no' }, parentKey: 'x2' });
    raw.items.push({ key: 'x2', furnitureId: 'blk-cube', rotation: 0, position: { x: 0, y: 0, z: 0 }, parentKey: 'x1' });
    raw.items.push({ key: 'bad key!', furnitureId: 'blk-cube' });
    raw.items.push({ key: 'x3', furnitureId: 'blk-cube', position: {}, parentKey: 'nope' });
    raw.unknown = 'dropped';
    raw.category = 'weird';
    const s = sanitizeBlueprint(raw)!;
    expect(s.items.map((i) => i.key)).toEqual([...bp.items.map((i) => i.key), 'x1', 'x2', 'x3']);
    // the cycle is cut once (x2 may stay on x1), the dangling link is cut
    const get = (k: string) => s.items.find((i) => i.key === k)!;
    expect(get('x1').parentKey).toBeUndefined();
    expect(get('x3').parentKey).toBeUndefined();
    expect(s.items.find((i) => i.key === 'x1')!.rotation).toBe(0);
    expect((s as unknown as Record<string, unknown>).unknown).toBeUndefined();
    expect(s.category).toBe('furniture-set');
    expect(sanitizeBlueprint({ ...raw, schemaVersion: 99 })).toBeUndefined();
    expect(sanitizeBlueprint({ ...raw, items: [] })).toBeUndefined();
    expect(sanitizeBlueprint('x')).toBeUndefined();
  });
});

describe('sample blueprints (§9.12)', () => {
  it('six samples, one per required theme, each placeable in an empty room', async () => {
    const { sampleBlueprints } = await import('../src/content/blueprints');
    const all = sampleBlueprints();
    expect(all.map((b) => b.name)).toEqual(['懸浮薄板階梯', '多層展示架', '自製雙層床', '咖啡廳桌椅組', '空中花園', '不可能的方塊環']);
    for (const bp of all) {
      expect(sanitizeBlueprint(JSON.parse(JSON.stringify(bp)))).toEqual(bp);
      const r = placeBlueprint(bp, catalog, createRoom('e', 12, 12), { x: 2 + bp.anchor.x, y: 2 + bp.anchor.y, z: bp.anchor.z });
      expect({ name: bp.name, problems: r.problems }).toEqual({ name: bp.name, problems: [] });
      expect(bp.dependencies.every((d) => d.builtIn)).toBe(true);
    }
    // the illusion keeps its exact heights
    const ill = all[5];
    expect(ill.items.map((i) => i.position.z).sort()).toEqual([0, 0, 0, 0, 0, 0, 0, 1, 2, 2]);
    expect(ill.camera).toEqual({ zoom: 1 });
  });
});
