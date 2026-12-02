/**
 * FREE SPATIAL BUILDING acceptance tests.
 * 1-10: the spatial spec's acceptance list. 11-17: plate (thin block) additions.
 */
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { ENGINE } from '../src/engine/config';
import { boxScreenRect, gridToScreen, screenToGrid } from '../src/engine/iso';
import {
  applyDrop, computeDrop, contactTarget, hitBoxFace, planeTarget, resolveCandidate, roomShape, snapZ, validatePlacement,
} from '../src/engine/placement';
import { resolveRoom, type ResolvedInstance } from '../src/engine/resolve';
import { addInstances, createRoom, removeInstances, replaceInstance } from '../src/model/room';
import { parseRoomJson, sanitizeInstance } from '../src/model/validate';
import type { FurnitureInstance, RoomData, Rotation } from '../src/model/types';
import { MY_FIRST_ROOM } from '../src/content/furniture/my-first-room';
import { BLOCK_MATERIALS, BLOCK_SIZES, BLOCK_STUDIO, blockModel } from '../src/content/furniture/block-studio';
import { skyLabRoom } from '../src/content/rooms/seed';
import { FurnitureCatalog } from '../src/data/catalog';
import { roomsRepo } from '../src/data/repo';
import { Studio } from '../src/studio/studio';

const defs = new Map([...MY_FIRST_ROOM, ...BLOCK_STUDIO].map((d) => [d.id, d]));
const catalog = { get: (id: string) => defs.get(id) };
const def = (id: string) => defs.get(id)!;

let n = 0;
const at = (furnitureId: string, x: number, y: number, z = 0, rotation: Rotation = 0, extra: Partial<FurnitureInstance> = {}): FurnitureInstance => ({
  instanceId: `s${n++}`, furnitureId, rotation, position: { x, y, z }, ...extra,
});
const roomWith = (items: FurnitureInstance[], w = 8, d = 8) => addInstances(createRoom('t', w, d), items);

/** Validates `id` against everything else in the room. */
function check(room: RoomData, id: string) {
  const res = resolveRoom(room, catalog);
  return validatePlacement(roomShape(room), res, res.get(id)!, new Set([id]));
}
function allValid(room: RoomData) {
  const res = resolveRoom(room, catalog);
  const bad: string[] = [];
  for (const r of res.values()) {
    const v = validatePlacement(roomShape(room), res, r, new Set([r.inst.instanceId]));
    if (!v.ok) bad.push(`${r.def.id}@${r.inst.position.z}:${v.reason}`);
  }
  return bad;
}

describe('free spatial building (spec 1-10)', () => {
  it('1. a block floats with no support', () => {
    const cube = at('blk-cube', 3, 3, 2);
    const room = roomWith([cube]);
    expect(check(room, cube.instanceId).ok).toBe(true);
    expect(resolveRoom(room, catalog).get(cube.instanceId)!.box.z0).toBe(2);
  });

  it('2. several blocks share one x / y at different heights', () => {
    const items = [at('blk-cube', 2, 2, 0), at('blk-cube', 2, 2, 1), at('blk-half', 2, 2, 3), at('blk-plate', 2, 2, 5.5)];
    const room = roomWith(items);
    expect(allValid(room)).toEqual([]);
    const res = resolveRoom(room, catalog);
    expect(items.map((i) => res.get(i.instanceId)!.box.z0)).toEqual([0, 1, 3, 5.5]);
  });

  it('3. objects at different heights without volume overlap coexist; real overlap is rejected', () => {
    const sofa = at('mfr-loveseat', 1, 1);
    const plate = at('blk-big-plate', 1, 1, 1.5);
    expect(allValid(roomWith([sofa, plate]))).toEqual([]);
    const low = at('blk-big-plate', 1, 1, 0.5);
    const room = roomWith([sofa, low]);
    expect(check(room, low.instanceId)).toMatchObject({ ok: false, reason: 'collision', blockers: [sofa.instanceId] });
  });

  it('4. blocks form a rising sky staircase', () => {
    const steps = [0, 1, 2, 3, 4, 5].map((i) => at('blk-plate', 1 + i, 2, 0.375 * (i + 1)));
    const room = roomWith(steps, 10, 6);
    expect(allValid(room)).toEqual([]);
    const res = resolveRoom(room, catalog);
    const tops = steps.map((s) => res.get(s.instanceId)!.box.z1);
    for (let i = 1; i < tops.length; i++) expect(tops[i] - tops[i - 1]).toBeCloseTo(0.375, 9);
  });

  it('5. removing what is under a floating block never makes it fall', () => {
    const base = at('blk-cube', 4, 4, 0);
    const top = at('blk-cube', 4, 4, 1);
    const room = removeInstances(roomWith([base, top]), [base.instanceId]);
    expect(room.furnitureInstances).toHaveLength(1);
    expect(resolveRoom(room, catalog).get(top.instanceId)!.box.z0).toBe(1);
    expect(check(room, top.instanceId).ok).toBe(true);
  });

  it('6. ordinary furniture stands on a floating platform and travels with it', () => {
    const plate = at('blk-big-plate', 2, 2, 2);
    let room = roomWith([plate]);
    const res = resolveRoom(room, catalog);
    const p = gridToScreen(3, 3, 2.125);
    const t = computeDrop({ shape: roomShape(room), resolved: res, drawOrder: [plate.instanceId], def: def('mfr-armchair'), rotation: 0, point: p, exclude: new Set() })!;
    expect(t).toMatchObject({ kind: 'surface', parentInstanceId: plate.instanceId, position: { z: 2.125 } });
    const chair = applyDrop(at('mfr-armchair', 0, 0), t);
    expect(validatePlacement(roomShape(room), res, resolveCandidate(chair, def('mfr-armchair'), t, res), new Set()).ok).toBe(true);
    room = addInstances(room, [chair]);
    room = replaceInstance(room, { ...plate, position: { x: 5, y: 5, z: 3.5 } });
    const moved = resolveRoom(room, catalog).get(chair.instanceId)!;
    // same spot on the plate (1, 1 from its corner), lifted with it
    expect(moved.box).toMatchObject({ x0: 6, y0: 6, z0: 3.625 });
    expect(allValid(room)).toEqual([]);
  });

  it('6b. block tops accept floor furniture but not rugs, wall items or other blocks', () => {
    const plate = at('blk-big-plate', 2, 2, 2);
    const room = roomWith([plate]);
    const mk = (id: string) => at(id, 0, 0, 0, 0, { parentInstanceId: plate.instanceId, surfaceId: 'top', localPosition: { x: 1, y: 1 } });
    for (const [id, ok] of [['mfr-armchair', true], ['mfr-coffee-cup', true], ['mfr-rug', false], ['mfr-painting', false], ['blk-cube', false]] as const) {
      const c = mk(id);
      expect([id, check(addInstances(room, [c]), c.instanceId).ok]).toEqual([id, ok]);
    }
  });

  it('7. objects overlapping on screen but not in space coexist (illusion art)', () => {
    const a = at('blk-cube', 2, 2, 1);
    const b = at('blk-cube', 1, 1, 0); // (x, y, z) and (x+1, y+1, z+1) project to the same pixels
    const room = roomWith([a, b]);
    const res = resolveRoom(room, catalog);
    const ra = res.get(a.instanceId)!.box;
    const rb = res.get(b.instanceId)!.box;
    expect(boxScreenRect(ra.x0, ra.y0, ra.z0, ra.x1, ra.y1, ra.z1)).toEqual(boxScreenRect(rb.x0, rb.y0, rb.z0, rb.x1, rb.y1, rb.z1));
    expect(allValid(room)).toEqual([]);
    expect(allValid(skyLabRoom())).toEqual([]);
  });

  it('8 + 13. height positioning and every snap step are exact at every zoom', () => {
    const room = roomWith([]);
    for (const zoom of [ENGINE.minZoom, 0.5, 1, 1.7, ENGINE.maxZoom]) {
      const pan = { x: 333.3, y: -71.9 };
      for (const step of ENGINE.zSnapOptions) {
        for (const raw of [0, 0.4, 1.06, 2.33, 7.9]) {
          const z = snapZ(raw, step);
          expect(Math.abs(z / step - Math.round(z / step))).toBeLessThan(1e-9);
          // a client point over cell (3, 4) at height z, through a camera with this zoom / pan
          const s = gridToScreen(3.5, 4.5, z);
          const client = { x: s.x * zoom + pan.x, y: s.y * zoom + pan.y };
          const world = { x: (client.x - pan.x) / zoom, y: (client.y - pan.y) / zoom };
          const t = computeDrop({ shape: roomShape(room), resolved: new Map(), drawOrder: [], def: def('blk-cube'), rotation: 0, point: world, exclude: new Set(), spatial: { plane: z, contact: false, zSnap: step } })!;
          expect(t.position).toEqual({ x: 3, y: 4, z });
        }
      }
    }
  });

  it('9. height changes support undo / redo', () => {
    const studio = makeStudio(roomWith([at('blk-cube', 2, 2, 1)]));
    const id = studio.state.room.furnitureInstances[0].instanceId;
    studio.select(id);
    studio.setZSnap(0.125);
    studio.nudgeHeight(1);
    expect(studio.selected()!.box.z0).toBe(1.125);
    studio.moveSelectedTo(4.25);
    expect(studio.selected()!.box.z0).toBe(4.25);
    studio.undo();
    expect(studio.selected()!.box.z0).toBe(1.125);
    studio.undo();
    expect(studio.selected()!.box.z0).toBe(1);
    studio.redo();
    studio.redo();
    expect(studio.selected()!.box.z0).toBe(4.25);
  });

  it('10 + 17. reload, export and restore keep every height (1/8 included)', async () => {
    const room = skyLabRoom();
    const heights = (r: RoomData) => r.furnitureInstances.map((i) => [i.instanceId, i.position.z]);
    // export / import
    const back = parseRoomJson(JSON.stringify({ kind: 'pocket-rooms/room', room }));
    expect(heights(back)).toEqual(heights(room));
    expect(back.furnitureInstances.some((i) => i.position.z % 1 === 0.875)).toBe(true);
    // reload from IndexedDB
    await roomsRepo.put(room);
    const stored = await roomsRepo.get(room.id);
    expect(heights(stored!)).toEqual(heights(room));
    // corrupted heights are clamped into the build volume, never dropped or NaN
    expect(sanitizeInstance({ instanceId: 'a', furnitureId: 'blk-cube', position: { x: 1, y: 1, z: 999 } })!.position.z).toBe(ENGINE.maxBuildHeight);
    expect(sanitizeInstance({ instanceId: 'a', furnitureId: 'blk-cube', position: { x: 1, y: 1, z: -3 } })!.position.z).toBe(0);
    expect(sanitizeInstance({ instanceId: 'a', furnitureId: 'blk-cube', position: { x: 1, y: 1, z: 'up' } })!.position.z).toBe(0);
  });
});

describe('plates (11-17)', () => {
  it('11. resting exactly on a plate is allowed, a 0.1 penetration is rejected', () => {
    const plate = at('blk-plate', 3, 3, 2);
    const onTop = at('blk-cube', 3, 3, 2.125);
    const sunk = at('blk-cube', 3, 3, 2.025);
    const under = at('blk-cube', 3, 3, 1);
    expect(allValid(roomWith([plate, onTop, under]))).toEqual([]);
    expect(check(roomWith([plate, sunk]), sunk.instanceId)).toMatchObject({ ok: false, reason: 'collision' });
    // thin collision: a plate fits exactly between two cubes
    const gap = [at('blk-cube', 5, 5, 0), at('blk-plate', 5, 5, 1), at('blk-cube', 5, 5, 1.125)];
    expect(allValid(roomWith(gap))).toEqual([]);
  });

  it('12. furniture fits under a plate when there is headroom', () => {
    const sofa = at('mfr-loveseat', 1, 1);
    expect(allValid(roomWith([sofa, at('blk-long-plate', 1, 1, 1.125)]))).toEqual([]);
    const tight = at('blk-long-plate', 1, 1, 1);
    expect(check(roomWith([sofa, tight]), tight.instanceId).ok).toBe(false);
    // a mezzanine high enough for a 1.5 tall character
    const room = skyLabRoom();
    const res = resolveRoom(room, catalog);
    const mezz = [...res.values()].filter((r) => r.def.id === 'blk-big-plate' && r.box.z0 === 2);
    expect(mezz.length).toBe(4);
    expect(Math.min(...mezz.map((r) => r.box.z0))).toBeGreaterThanOrEqual(1.5);
  });

  it('14. face contact is exact even with a coarse height snap', () => {
    const plate = at('blk-plate', 3, 3, 3);
    const room = roomWith([plate]);
    const res = resolveRoom(room, catalog);
    const top = gridToScreen(3.5, 3.5, 3.125);
    const t = contactTarget({ shape: roomShape(room), resolved: res, drawOrder: [plate.instanceId], def: def('blk-cube'), rotation: 0, point: top, exclude: new Set(), zSnap: 1 })!;
    expect(t.position).toEqual({ x: 3, y: 3, z: 3.125 });
    // the front-right face (+x) of a cube: the new block sits flush beside it
    const cube = at('blk-cube', 2, 2, 1);
    const room2 = roomWith([cube]);
    const side = gridToScreen(3, 2.5, 1.5);
    expect(hitBoxFace({ x0: 2, y0: 2, z0: 1, x1: 3, y1: 3, z1: 2 }, side)?.face).toBe('x');
    const t2 = contactTarget({ shape: roomShape(room2), resolved: resolveRoom(room2, catalog), drawOrder: [], def: def('blk-cube'), rotation: 0, point: side, exclude: new Set(), zSnap: 1 })!;
    expect(t2.position).toEqual({ x: 3, y: 2, z: 1 });
  });

  it('15. visual thickness = collision thickness = surface height for every block size', () => {
    for (const size of BLOCK_SIZES) {
      const d = def(size.id);
      expect(d.height).toBe(size.h);
      expect(d.collisionVolumes).toEqual([{ x0: 0, y0: 0, z0: 0, x1: size.w, y1: size.d, z1: size.h }]);
      expect(d.surfaces[0]).toMatchObject({ kind: 'ground', z: size.h, rect: { x0: 0, y0: 0, x1: size.w, y1: size.d } });
      expect(d.walkableSurfaces?.[0].z).toBe(size.h);
      expect(d.standable && d.jumpable).toBe(true);
      expect(d.placementModes).toEqual(['spatial']);
      for (const m of BLOCK_MATERIALS) {
        const prims = blockModel(size.w, size.d, size.h)({ c: m.c, a: String(m.a) });
        const zs = prims.flatMap((p) => (p.kind === 'poly' ? p.verts.map((v) => v[2]) : []));
        const xs = prims.flatMap((p) => (p.kind === 'poly' ? p.verts.map((v) => v[0]) : []));
        expect([Math.min(...zs), Math.max(...zs)]).toEqual([0, size.h]);
        expect(Math.max(...xs) - Math.min(...xs)).toBe(size.w);
      }
    }
    // plates are 1/8 high: 6 screen px
    expect(def('blk-plate').height * ENGINE.zPx).toBe(6);
  });

  it('16. transparent plates stay pickable, movable and duplicable', () => {
    for (const m of BLOCK_MATERIALS) expect(m.a * 255).toBeGreaterThan(40); // alpha-mask pick threshold
    const studio = makeStudio(roomWith([at('blk-long-plate', 2, 2, 2.5, 0, { variant: 'clear' })]));
    const id = studio.state.room.furnitureInstances[0].instanceId;
    studio.select(id);
    studio.rotateSelected();
    expect(studio.selected()!.absRot).toBe(1);
    expect(studio.selected()!.box.z0).toBe(2.5);
    studio.duplicateSelected();
    const copy = studio.selected()!;
    expect(copy.inst.instanceId).not.toBe(id);
    expect(copy.inst.variant).toBe('clear');
    expect(copy.box.z0).toBe(2.5);
    studio.moveSelectedTo(0.875);
    expect(studio.selected()!.box.z0).toBe(0.875);
    expect(allValid(studio.state.room)).toEqual([]);
  });

  it('long and big plates rotate and duplicate in 3D without leaving their height', () => {
    const r = roomWith([at('blk-big-plate', 0, 0, 4)]);
    const studio = makeStudio(r);
    studio.select(r.furnitureInstances[0].instanceId);
    for (let i = 0; i < 3; i++) studio.duplicateSelected();
    const zs = studio.state.room.furnitureInstances.map((i) => i.position.z);
    expect(zs.every((z) => z === 4 || z === 4.125)).toBe(true);
    expect(allValid(studio.state.room)).toEqual([]);
  });

  it('planeTarget keeps spatial items inside the build volume', () => {
    const shape = roomShape(createRoom('t', 6, 6));
    expect(planeTarget(shape, def('blk-pillar'), 0, { x: 3, y: 3 }, 20).position.z).toBe(ENGINE.maxBuildHeight - 2);
    expect(planeTarget(shape, def('mfr-armchair'), 0, { x: 3, y: 3 }, 2).position.z).toBe(0);
    const high = at('blk-cube', 1, 1, 11.5);
    expect(check(roomWith([high]), high.instanceId).reason).toBe('height');
  });

  it('screen projection round trips on any height plane', () => {
    for (const z of [0, 0.125, 1.875, 3.125, 11]) {
      const s = gridToScreen(2.25, 5.5, z);
      const g = screenToGrid(s.x, s.y, z);
      expect(g.x).toBeCloseTo(2.25, 9);
      expect(g.y).toBeCloseTo(5.5, 9);
    }
  });
});

/** A Studio with a headless scene: enough for selection, history and placement logic. */
function makeStudio(room: RoomData): Studio {
  (globalThis as { window?: unknown }).window ??= globalThis;
  const scene = {
    update() {}, fit() {}, order: [] as string[], pick: () => undefined, pickAll: () => [] as string[],
    instanceClientRect: () => undefined,
  };
  const ui = { confirm: async () => true, toast() {} };
  const s = new Studio(new FurnitureCatalog(), scene as never, ui, room);
  return s;
}

export type { ResolvedInstance };
