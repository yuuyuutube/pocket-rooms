import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FurnitureCatalog } from '../src/data/catalog';
import { roomsRepo } from '../src/data/repo';
import { CHRISTMAS } from '../src/content/furniture/christmas';
import { SNOWVIEW_INN } from '../src/content/furniture/snowview-inn';
import { SHEEP_NEW_YEAR } from '../src/content/furniture/sheep-new-year';
import { CURRENT_RELEASE } from '../src/content/releases';
import { EXTERIORS } from '../src/content/exteriors';
import { christmasRoom } from '../src/content/rooms/seed';
import { exteriorBounds } from '../src/art/exterior';
import { backdropBounds } from '../src/render/backdrop';
import { createRoom } from '../src/model/room';
import { parseRoomJson } from '../src/model/validate';
import { resolveRoom } from '../src/engine/resolve';
import { roomShape, validatePlacement } from '../src/engine/placement';
import { Studio } from '../src/studio/studio';

const catalog = new FurnitureCatalog();
afterEach(() => vi.useRealTimers());

describe('Seasonal release and Christmas room template', () => {
  it('ships a curated release with available content and stable unique IDs', () => {
    expect(new Set(catalog.list().map((d) => d.id)).size).toBe(catalog.list().length);
    expect(CURRENT_RELEASE.furniture.map((id) => catalog.get(id)?.id)).toEqual([...SHEEP_NEW_YEAR, ...SNOWVIEW_INN, ...CHRISTMAS].map((d) => d.id));
    expect(CURRENT_RELEASE.exteriors).toEqual(EXTERIORS.map((e) => e.id));
    expect(catalog.collection('warm-christmas')?.name).toBe('暖木聖誕小屋');
    for (const id of ['xmas-tree', 'xmas-gift', 'xmas-long-gift']) expect(catalog.get(id)?.variants).toHaveLength(3);
    expect(CURRENT_RELEASE.furniture).not.toContain('mfr-alarm-clock');
  });

  it('places the whole template legally, including wall hangings and multi-level presents', () => {
    const room = christmasRoom(), res = resolveRoom(room, catalog);
    const bad: string[] = [];
    for (const r of res.values()) {
      const result = validatePlacement(roomShape(room), res, r, new Set([r.inst.instanceId]));
      if (!result.ok) bad.push(`${r.def.id}: ${result.reason}`);
    }
    expect(bad).toEqual([]);
    expect(new Set(room.furnitureInstances.map((i) => i.furnitureId))).toEqual(new Set(CHRISTMAS.map((d) => d.id)));
    const stack = [...res.values()].find((r) => r.parentId && r.def.id === 'xmas-gift')!;
    expect(stack.box.z0).toBeCloseTo(0.55);
    const cocoa = [...res.values()].find((r) => r.def.id === 'xmas-cocoa')!;
    expect(cocoa.box.z0).toBeCloseTo(0.6);
    expect(cocoa.absRot).toBe(1);
  });
});

describe('room exteriors', () => {
  it('round-trips each exterior through storage, JSON export, duplication and import', async () => {
    for (const e of EXTERIORS) {
      const room = createRoom(e.name, 6, 5, { environmentSettings: { background: '#abcdef', exterior: e.id } });
      await roomsRepo.put(room);
      const stored = (await roomsRepo.get(room.id))!;
      expect(stored.environmentSettings).toEqual(room.environmentSettings);
      const imported = parseRoomJson(JSON.stringify({ kind: 'pocket-rooms/room', room: stored }));
      expect(imported.environmentSettings).toEqual(room.environmentSettings);
      const copy = structuredClone(imported);
      copy.id = `${room.id}_copy`;
      copy.environmentSettings.exterior = EXTERIORS.find((other) => other.id !== e.id)!.id;
      await roomsRepo.put(copy);
      expect((await roomsRepo.get(room.id))!.environmentSettings.exterior).toBe(e.id);
    }
  });

  it('keeps old rooms as pure-colour rooms and drops malformed exterior IDs', () => {
    const old = createRoom('old');
    expect(parseRoomJson(JSON.stringify(old)).environmentSettings).toEqual(old.environmentSettings);
    const broken = { ...old, environmentSettings: { ...old.environmentSettings, exterior: '<script>bad</script>' } };
    expect(parseRoomJson(JSON.stringify(broken)).environmentSettings.exterior).toBeUndefined();
  });

  it('supports selection, no-op selection, undo/redo, removal and room switching', () => {
    vi.useFakeTimers();
    (globalThis as { window?: unknown }).window ??= globalThis;
    const scene = { update() {}, fit() {}, releaseUnused() {} };
    const initial = createRoom('first');
    const studio = new Studio(catalog, scene as never, { confirm: async () => true, toast() {} }, initial);
    studio.setExterior('snow-pines');
    const selected = studio.state.room;
    studio.setExterior('snow-pines');
    expect(studio.state.room).toBe(selected);
    studio.setExterior('invalid-id');
    expect(studio.state.room).toBe(selected);
    studio.setBackground('#123456');
    expect(studio.state.room.environmentSettings.exterior).toBe('snow-pines');
    studio.undo(); studio.undo();
    expect(studio.state.room.environmentSettings).toEqual(initial.environmentSettings);
    studio.redo();
    expect(studio.state.room.environmentSettings.exterior).toBe('snow-pines');
    studio.setExterior();
    expect(studio.state.room.environmentSettings.exterior).toBeUndefined();
    studio.undo();
    const other = createRoom('second');
    studio.loadRoom(other);
    expect(studio.state.room.environmentSettings.exterior).toBeUndefined();
    expect(other.environmentSettings).toEqual(initial.environmentSettings);
    vi.clearAllTimers();
  });

  it('surrounds the entire floor and walls for minimum, maximum and rectangular rooms', () => {
    for (const [w, d] of [[3, 3], [24, 24], [3, 24], [24, 3], [8, 7]]) {
      const room = createRoom('bounds', w, d);
      const exterior = exteriorBounds(room), inside = backdropBounds(room);
      expect(Object.values(exterior).every(Number.isFinite)).toBe(true);
      expect(exterior.left).toBeLessThan(inside.left);
      expect(exterior.right).toBeGreaterThan(inside.right);
      expect(exterior.top).toBeLessThan(inside.top);
      expect(exterior.bottom).toBeGreaterThan(inside.bottom);
    }
  });
});
