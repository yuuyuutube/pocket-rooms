import { describe, expect, it } from 'vitest';
import { Studio } from '../src/studio/studio';
import { FurnitureCatalog } from '../src/data/catalog';
import { createRoom } from '../src/model/room';
import { checkFurnitureDefinition } from '../src/model/furnitureSchema';
import type { FurnitureDefinition } from '../src/model/types';

const player = (): FurnitureDefinition => ({
  id: 'mine.music-box', schemaVersion: 2, name: '音樂盒', category: 'small', collectionId: 'user', tags: [],
  art: { kind: 'image', views: { 0: { assetId: 'x', anchor: { x: 1, y: 1 }, scale: 0.5 } } },
  footprint: { w: 1, d: 1 }, height: 0.5, availableRotations: [0], placementType: 'floor', collisionType: 'solid', stackTags: [],
  surfaces: [], variants: [], animation: null, interactionPoints: [], createdAt: 0, updatedAt: 0,
  abilities: ['decorative', 'functional'],
  functions: [{ functionId: 'room.bgm', params: { track: 'waltz', volume: 0.6 }, trigger: 'tap', scope: 'room' }],
});

function setup() {
  (globalThis as { window?: unknown }).window ??= globalThis;
  const catalog = new FurnitureCatalog();
  catalog.setOverlay([player()]);
  const room = createRoom('r', 4, 4);
  room.furnitureInstances = [{ instanceId: 'fi1', furnitureId: 'mine.music-box', rotation: 0, position: { x: 1, y: 1, z: 0 } }];
  const scene = { update() {}, fit() {}, pickAll: () => ['fi1'], pick: () => 'fi1', instanceClientRect: () => undefined };
  const studio = new Studio(catalog, scene as never, { confirm: async () => true, toast() {} }, room);
  const calls: string[] = [];
  studio.functionHost = { activate: (inst, _def, b) => calls.push(`${inst.instanceId}:${b[0].functionId}`) };
  return { studio, calls };
}

describe('functional furniture reservation', () => {
  it('only names built-in functions with plain values (no code from imports)', () => {
    expect(checkFurnitureDefinition(player()).issues.filter((i) => i.level === 'error')).toEqual([]);
    const bad = { ...player(), functions: [{ functionId: 'room.bgm', params: { run: { code: 'alert(1)' } } }] };
    const r = checkFurnitureDefinition(bad);
    expect(r.value?.functions?.[0].params?.run).toBeUndefined();
  });

  it('view mode tap activates through the registry; edit mode tap never does', () => {
    const { studio, calls } = setup();
    studio.tap({ x: 0, y: 0 });
    expect(calls).toEqual([]);
    studio.setMode('view');
    studio.tap({ x: 0, y: 0 });
    expect(calls).toEqual(['fi1:room.bgm']);
    expect(studio.state.selection).toBeNull();
  });

  it('without a registry the furniture is ordinary furniture', () => {
    const { studio } = setup();
    studio.functionHost = undefined;
    studio.setMode('view');
    expect(() => studio.tap({ x: 0, y: 0 })).not.toThrow();
  });
});
