import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { prefs, roomsRepo } from '../src/data/repo';
import { seedRooms, sampleRoom } from '../src/content/rooms/seed';
import { parseRoomJson, ImportError } from '../src/model/validate';
import { addInstances, createRoom } from '../src/model/room';

describe('persistence (IndexedDB)', () => {
  it('stores several rooms independently', async () => {
    const [a, b, c] = seedRooms();
    for (const r of [a, b, c]) await roomsRepo.put(r);
    const list = await roomsRepo.list();
    expect(list.map((r) => r.id)).toEqual([a.id, b.id, c.id]);

    // editing one room never touches another
    const moved = { ...a, name: '改過的', furnitureInstances: a.furnitureInstances.slice(1) };
    await roomsRepo.put(moved);
    const a2 = await roomsRepo.get(a.id);
    const b2 = await roomsRepo.get(b.id);
    expect(a2!.name).toBe('改過的');
    expect(a2!.furnitureInstances.length).toBe(a.furnitureInstances.length - 1);
    expect(b2).toEqual(b);

    await roomsRepo.delete(c.id);
    expect(await roomsRepo.count()).toBe(2);
  });

  it('round-trips a room with stacked children unchanged', async () => {
    const room = sampleRoom();
    await roomsRepo.put(room);
    const back = await roomsRepo.get(room.id);
    expect(back).toEqual(room);
    const withParent = back!.furnitureInstances.filter((i) => i.parentInstanceId);
    expect(withParent.length).toBeGreaterThan(5);
  });

  it('keeps preferences', async () => {
    await prefs.setFavorites(['mfr-bed', 'mfr-vase']);
    await prefs.setLastRoom('room_x');
    expect(await prefs.favorites()).toEqual(['mfr-bed', 'mfr-vase']);
    expect(await prefs.lastRoom()).toBe('room_x');
  });
});

describe('room import safety', () => {
  it('rejects broken files without throwing anything but ImportError', () => {
    const bad = ['', '{', 'null', '[]', '42', '{"kind":"pocket-rooms/room","room":7}', '{"size":{"w":"x"}}'];
    for (const text of bad) {
      expect(() => parseRoomJson(text), text).toThrow(ImportError);
    }
  });

  it('accepts its own export format and repairs dangerous values', () => {
    const room = addInstances(createRoom('匯出測試', 6, 5), [
      { instanceId: 'fi_ok', furnitureId: 'mfr-bed', rotation: 1, position: { x: 1, y: 1, z: 0 } },
      { instanceId: 'fi_kid', furnitureId: 'mfr-cushion', rotation: 0, position: { x: 0, y: 0, z: 0 }, parentInstanceId: 'fi_ok', surfaceId: 'top', localPosition: { x: 0.5, y: 0.5 } },
      { instanceId: 'fi_orphan', furnitureId: 'mfr-book', rotation: 0, position: { x: 0, y: 0, z: 0 }, parentInstanceId: 'nope', surfaceId: 'top', localPosition: { x: 0.2, y: 0.2 } },
    ]);
    const text = JSON.stringify({ kind: 'pocket-rooms/room', schemaVersion: 1, room: { ...room, size: { w: 6, d: 5 } } });
    const parsed = parseRoomJson(text);
    expect(parsed.name).toBe('匯出測試');
    expect(parsed.furnitureInstances.map((i) => i.instanceId)).toEqual(['fi_ok', 'fi_kid', 'fi_orphan']);
    // a dangling parent link is dropped: the item falls back to the floor instead of crashing
    const orphan = parsed.furnitureInstances.find((i) => i.instanceId === 'fi_orphan')!;
    expect(orphan.parentInstanceId).toBeUndefined();
    expect(parsed.furnitureInstances.find((i) => i.instanceId === 'fi_kid')!.parentInstanceId).toBe('fi_ok');

    // impossible sizes are refused, never silently loaded
    expect(() => parseRoomJson(JSON.stringify({ ...room, size: { w: 9999, d: -3 } }))).toThrow(ImportError);
    // short tile arrays are repaired
    const repaired = parseRoomJson(JSON.stringify({ ...room, floorData: { tiles: ['tatami'] } }));
    expect(repaired.floorData.tiles.length).toBe(30);
    expect(repaired.floorData.tiles[0]).toBe('tatami');
  });
});
