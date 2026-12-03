import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { FurnitureDefinition } from '../src/model/types';
import { FurnitureCatalog } from '../src/data/catalog';
import { roomsRepo, prefs } from '../src/data/repo';
import { createRoom } from '../src/model/room';
import { Studio } from '../src/studio/studio';
import { checkFurnitureDefinition } from '../src/model/furnitureSchema';
import { resolveRoom, resolvedSurfaces } from '../src/engine/resolve';
import { roomShape, validatePlacement } from '../src/engine/placement';
import { newFurniture, partShape } from '../src/lab/draft';
import {
  clampBox, fitInside, moveRect, newSurface, setModes, setPlacementType, setVolumes, shelfVolumes, surfaceProblems, tableVolumes, volumesOf,
} from '../src/lab/spatial';
import { buildScene, SCENES, keepValid } from '../src/lab/testRoom';
import { checkRotations } from '../src/lab/RotationCompare';

const catalog = new FurnitureCatalog();

/** A 2 x 1 x 1.5 three-tier shelf drawn as an image (no real asset needed by the engine). */
function shelf(): FurnitureDefinition {
  const d = newFurniture('ground', 1000);
  const view = { assetId: 'img-shelf', anchor: { x: 100, y: 200 }, scale: 0.5 };
  return {
    ...d, id: 'lab_shelf', name: '三層架', category: 'storage', footprint: { w: 2, d: 1 }, height: 1.5,
    art: { kind: 'image', views: { 0: view, 1: view } }, availableRotations: [0, 1],
    surfaces: [
      { id: 'top', name: '頂面', rect: { x0: 0, y0: 0, x1: 2, y1: 1 }, z: 1.5, accepts: ['small', 'soft'] },
      { id: 's2', name: '中層', rect: { x0: 0.125, y0: 0.125, x1: 1.875, y1: 0.875 }, z: 1, accepts: ['small', 'soft'] },
      { id: 's3', name: '下層', rect: { x0: 0.125, y0: 0.125, x1: 1.875, y1: 0.875 }, z: 0.5, accepts: ['small', 'soft'] },
    ],
  };
}

describe('collision volumes', () => {
  it('stores the default single box as "no override" and keeps boxes inside the bounds', () => {
    const d = shelf();
    expect(volumesOf(d)).toEqual([{ x0: 0, y0: 0, z0: 0, x1: 2, y1: 1, z1: 1.5 }]);
    expect(setVolumes(d, volumesOf(d)).collisionVolumes).toBeUndefined();
    const v = setVolumes(d, [{ x0: -1, y0: 0, z0: 0, x1: 5, y1: 1, z1: 9 }]).collisionVolumes!;
    expect(v[0]).toEqual({ x0: 0, y0: 0, z0: 0, x1: 2, y1: 1, z1: 1.5 });
    expect(clampBox(d)({ x0: 1.99, y0: 0, z0: 0, x1: 1.99, y1: 1, z1: 1 }).x1).toBeGreaterThan(1.99 - 1e-9);
  });

  it('shelf collision leaves every shelf open while a solid box encloses the lower ones', () => {
    const d = shelf();
    expect(surfaceProblems(d).map((p) => p.surfaceId)).toEqual(['s2', 's3']);
    const open = { ...d, collisionVolumes: shelfVolumes(d) };
    expect(surfaceProblems(open)).toEqual([]);
    const { value, issues } = checkFurnitureDefinition(open);
    expect(issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(issues.some((i) => i.path.startsWith('surfaces'))).toBe(false);
    expect(value!.collisionVolumes!.every((b) => b.z1 <= 1.5 && b.x1 <= 2 && b.y1 <= 1)).toBe(true);
  });

  it('table collision is a slab on legs that stays inside footprint x height', () => {
    const d = { ...shelf(), height: 0.75, surfaces: [{ id: 'top', rect: { x0: 0, y0: 0, x1: 2, y1: 1 }, z: 0.75, accepts: ['small'] }] };
    const t = tableVolumes(d);
    expect(t).toHaveLength(5);
    expect(t[0]).toMatchObject({ z0: 0.625, z1: 0.75 });
    expect(checkFurnitureDefinition({ ...d, collisionVolumes: t }).value).toBeTruthy();
  });

  it('a thin plate part keeps visual, collision and surface thickness identical', () => {
    const p = partShape(newFurniture('plate', 1), 2, 2, 0.125);
    expect(p.collisionVolumes).toEqual([{ x0: 0, y0: 0, x1: 2, y1: 2, z0: 0, z1: 0.125 }]);
    expect(p.surfaces[0].z).toBe(0.125);
    expect(p.walkableSurfaces![0].z).toBe(0.125);
  });

  it('resizing keeps volumes and surfaces inside the new bounds', () => {
    const d = { ...shelf(), collisionVolumes: shelfVolumes(shelf()) };
    const small = fitInside({ ...d, footprint: { w: 1, d: 1 }, height: 1 });
    expect(small.collisionVolumes!.every((b) => b.x1 <= 1 && b.z1 <= 1)).toBe(true);
    expect(small.surfaces.every((s) => s.rect.x1 <= 1 && s.z <= 1)).toBe(true);
    expect(checkFurnitureDefinition(small).issues.filter((i) => i.level === 'error')).toEqual([]);
  });
});

describe('surfaces and placement rules', () => {
  it('moves a surface without resizing it and stops at the footprint edge', () => {
    const d = shelf();
    expect(moveRect(d, d.surfaces[1].rect, 5, 0)).toEqual({ x0: 0.25, y0: 0.125, x1: 2, y1: 0.875 });
    expect(newSurface(d).id).toBe('s4');
  });

  it('validates surface names and the enabled flag, and the engine skips disabled surfaces', () => {
    const d = shelf();
    d.surfaces[2] = { ...d.surfaces[2], enabled: false };
    const { value, issues } = checkFurnitureDefinition(d);
    expect(issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(value!.surfaces[0].name).toBe('頂面');
    expect(value!.surfaces[2].enabled).toBe(false);
    expect(checkFurnitureDefinition({ ...d, surfaces: [{ ...d.surfaces[0], enabled: 'yes' }] }).issues.some((i) => i.path === 'surfaces[0].enabled')).toBe(true);
    const cat = new FurnitureCatalog();
    cat.setOverlay([value!]);
    const room = { ...createRoom('t', 6, 6), furnitureInstances: [{ instanceId: 'a', furnitureId: d.id, rotation: 0 as const, position: { x: 1, y: 1, z: 0 } }] };
    const r = resolveRoom(room, cat).get('a')!;
    expect(resolvedSurfaces(r).map((s) => s.surfaceId)).toEqual(['top', 's2']);
  });

  it('switching placement types keeps the related fields consistent', () => {
    const d = setModes(shelf(), ['ground', 'surface']);
    expect(d.stackTags).toEqual(['small']);
    const wall = setPlacementType({ ...d, availableRotations: [0, 1, 2, 3] }, 'wall');
    expect(wall.placementModes).toBeUndefined();
    expect(wall.availableRotations).toEqual([0, 1]);
    expect(wall.wallElevation).toBe(1.25);
    const rug = setPlacementType(d, 'rug');
    expect(rug.collisionType).toBe('rug');
    expect(rug.stackTags).toEqual([]);
    expect(setPlacementType(rug, 'floor').collisionType).toBe('solid');
    expect(setModes(d, []).placementModes).toEqual(['ground']);
  });
});

describe('rotation check', () => {
  it('flags an anchor far from the footprint front corner and a much shorter rotation', () => {
    const d = { ...shelf(), footprint: { w: 1, d: 1 } };
    const ok = { anchor: { x: 50, y: 152 }, scale: 0.5 }; // drop (200-152)*0.5 = 24 = expected for 1x1
    const low = { anchor: { x: 50, y: 100 }, scale: 0.5 };
    const res = checkRotations(d, { 0: { view: ok, w: 100, h: 200, mirror: false }, 1: { view: low, w: 100, h: 200, mirror: false } });
    expect(res[0].notes).toEqual([]);
    expect(res[1].notes.length).toBe(2);
    expect(res[2].state).toBe('none');
  });
});

describe('test room scenes', () => {
  const engineOk = (room: ReturnType<typeof buildScene>['room'], cat: FurnitureCatalog) => {
    const resolved = resolveRoom(room, cat);
    for (const r of resolved.values()) {
      const v = validatePlacement(roomShape(room), resolved, r, new Set());
      if (!v.ok) return false;
    }
    return true;
  };

  it('builds all six scenes with the real placement rules for a shelf, a cup-like item, a wall item and a block', () => {
    const cat = new FurnitureCatalog();
    const cup = { ...newFurniture('tabletop', 1), id: 'lab_cup', art: { kind: 'image' as const, views: { 0: { assetId: 'img-c', anchor: { x: 10, y: 20 }, scale: 0.5 } } } };
    const wall = { ...newFurniture('wall', 1), id: 'lab_wall', availableRotations: [0, 1] as Array<0 | 1>, art: { kind: 'image' as const, views: { 0: { assetId: 'img-w', anchor: { x: 10, y: 20 }, scale: 0.5 }, 1: { mirrorOf: 0 as const, anchor: { x: 10, y: 20 }, scale: 0.5 } } } };
    const block = { ...partShape(newFurniture('block', 1), 1, 1, 0.5), id: 'lab_block' };
    const sh = { ...shelf(), collisionVolumes: shelfVolumes(shelf()) };
    for (const def of [sh, cup, wall, block]) {
      cat.setOverlay([def]);
      for (const s of SCENES) {
        const r = buildScene(s.id, def, cat);
        expect(engineOk(r.room, cat)).toBe(true);
        expect(r.testPlaced, `${def.id} in scene ${s.id}`).toBeGreaterThan(0);
      }
    }
    // scene D puts test objects on the shelf's surfaces as real parented children
    cat.setOverlay([sh]);
    const d = buildScene('D', sh, cat).room;
    const kids = d.furnitureInstances.filter((i) => i.parentInstanceId);
    expect(new Set(kids.map((k) => k.surfaceId))).toEqual(new Set(['top', 's2', 's3']));
    // scene C puts the small item on tables of different heights
    cat.setOverlay([cup]);
    const c = buildScene('C', cup, cat).room;
    expect(c.furnitureInstances.filter((i) => i.furnitureId === 'lab_cup' && i.parentInstanceId).length).toBeGreaterThanOrEqual(4);
  });

  it('drops what the engine refuses instead of forcing it in', () => {
    const room = createRoom('t', 4, 4);
    const a = { instanceId: 'a', furnitureId: 'blk-cube', rotation: 0 as const, position: { x: 0, y: 0, z: 0 } };
    const b = { instanceId: 'b', furnitureId: 'blk-cube', rotation: 0 as const, position: { x: 0.5, y: 0, z: 0 } };
    const out = { instanceId: 'c', furnitureId: 'blk-cube', rotation: 0 as const, position: { x: 3.5, y: 0, z: 0 } };
    const { kept, rejected } = keepValid(room, [a, b, out], catalog);
    expect(kept.map((i) => i.instanceId)).toEqual(['a']);
    expect(rejected).toHaveLength(2);
  });

  it('the Studio sandbox never writes rooms, favourites, recents or the last room', async () => {
    (globalThis as { window?: unknown }).window ??= globalThis;
    const scene = { update() {}, fit() {} };
    const real = createRoom('real');
    await roomsRepo.put(real);
    const cat = new FurnitureCatalog();
    const studio = new Studio(cat, scene as never, { confirm: async () => true, toast() {} }, real);
    const before = await roomsRepo.list();
    const def = { ...shelf(), collisionVolumes: shelfVolumes(shelf()) };
    const r = buildScene('A', def, (cat.setOverlay([def]), cat));
    await studio.enterSandbox(r.room, [def], 'A');
    expect(studio.state.sandbox).toEqual({ scene: 'A' });
    studio.toggleFavorite('mfr-bed');
    studio.rename('changed');
    await studio.saveNow();
    await new Promise((ok) => setTimeout(ok, 900)); // the debounced autosave has fired by now
    expect(await roomsRepo.list()).toEqual(before);
    expect(await roomsRepo.get(r.room.id)).toBeUndefined();
    expect(await prefs.favorites()).not.toContain('mfr-bed');
    expect(await prefs.lastRoom()).toBe(real.id); // only the real room was saved (before entering)
    expect(cat.get(def.id)).toBe(def);
    expect(cat.list().some((d) => d.id === def.id)).toBe(true);
    studio.exitSandbox();
    expect(studio.state.room).toBe(real);
    expect(studio.state.sandbox).toBeNull();
    expect(cat.get(def.id)).toBeUndefined();
  });
});
