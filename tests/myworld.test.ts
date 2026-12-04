import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { Studio, MAX_SNAPSHOTS } from '../src/studio/studio';
import { FurnitureCatalog } from '../src/data/catalog';
import { cloneRoom, createRoom } from '../src/model/room';
import { sanitizeRoom } from '../src/model/validate';
import { resolveRoom } from '../src/engine/resolve';
import { db } from '../src/data/db';
import { roomsRepo } from '../src/data/repo';
import { roomCategories, DEFAULT_ROOM_CATEGORIES } from '../src/data/roomCategories';
import { complexRoom } from './fixtures';
import { ROOM_STAGE2 } from './legacy/samples';

const catalog = new FurnitureCatalog();

function studioWith(room = complexRoom(), choose?: string) {
  (globalThis as { window?: unknown }).window ??= globalThis;
  const scene = { update() {}, fit() {}, releaseUnused() {}, pickAll: () => [], pick: () => undefined, instanceClientRect: () => undefined };
  const toasts: string[] = [];
  const ui = { confirm: async () => true, toast: (m: string) => toasts.push(m), ...(choose ? { choose: async () => choose } : {}) };
  return { studio: new Studio(catalog, scene as never, ui, room), toasts };
}

beforeEach(async () => {
  const d = await db();
  for (const s of ['rooms', 'kv'] as const) await d.clear(s);
});

describe('room copy', () => {
  it('gives every instance a new id and remaps parent links inside the copy', () => {
    const src = complexRoom();
    src.furnitureInstances[0].customState = { linkedTo: src.furnitureInstances[1].instanceId, note: 'keep' };
    const copy = cloneRoom(src);
    const oldIds = new Set(src.furnitureInstances.map((i) => i.instanceId));
    const newIds = new Set(copy.furnitureInstances.map((i) => i.instanceId));
    expect(copy.id).not.toBe(src.id);
    expect(newIds.size).toBe(oldIds.size);
    for (const id of newIds) expect(oldIds.has(id)).toBe(false);
    for (const i of copy.furnitureInstances) if (i.parentInstanceId) expect(newIds.has(i.parentInstanceId)).toBe(true);
    expect(copy.furnitureInstances[0].customState).toEqual({ linkedTo: copy.furnitureInstances[1].instanceId, note: 'keep' });
    // same layout: every resolved box matches its counterpart
    const a = [...resolveRoom(src, catalog).values()];
    const b = [...resolveRoom(copy, catalog).values()];
    expect(b.map((r) => [r.def.id, r.box, r.absRot])).toEqual(a.map((r) => [r.def.id, r.box, r.absRot]));
    expect(copy.floorData).toEqual(src.floorData);
    expect(copy.wallData).toEqual(src.wallData);
  });
});

describe('room metadata', () => {
  it('sanitises MY WORLD fields and leaves old rooms without them', () => {
    const old = sanitizeRoom(ROOM_STAGE2);
    for (const k of ['categoryId', 'tags', 'favorite', 'archived', 'camera', 'origin', 'snapshot']) expect(k in old).toBe(false);
    const r = sanitizeRoom({
      ...ROOM_STAGE2, categoryId: 'cat-home', tags: ['  冬天 ', '冬天', '', 5, 'x'.repeat(40)], favorite: true, archived: 'yes',
      camera: { x: 1, y: 2, zoom: 99 }, origin: { kind: 'duplicate', from: 'room_a', name: 'A', at: 5 }, snapshot: { of: '../bad' },
    });
    expect(r.categoryId).toBe('cat-home');
    expect(r.tags).toEqual(['冬天', 'x'.repeat(20)]);
    expect(r.favorite).toBe(true);
    expect(r.archived).toBeUndefined();
    expect(r.camera!.zoom).toBe(10);
    expect(r.origin).toEqual({ kind: 'duplicate', from: 'room_a', name: 'A', at: 5 });
    expect(r.snapshot).toBeUndefined();
  });

  it('categories are editable; defaults are only a starting point', async () => {
    expect((await roomCategories.list()).map((c) => c.name)).toEqual(DEFAULT_ROOM_CATEGORIES.map((c) => c.name));
    const c = await roomCategories.add('昭和喫茶店', 'food');
    await roomCategories.update('cat-shop', { name: '小店' });
    await roomCategories.remove('cat-lab');
    const list = await roomCategories.list();
    expect(list.map((x) => x.name)).toContain('昭和喫茶店');
    expect(list.find((x) => x.id === 'cat-shop')!.name).toBe('小店');
    expect(list.some((x) => x.id === 'cat-lab')).toBe(false);
    await roomCategories.move(c!.id, -1);
    expect((await roomCategories.list()).at(-2)!.id).toBe(c!.id);
  });

  it('favourite / category survive undo and redo (metadata is not layout)', async () => {
    const { studio } = studioWith();
    await roomsRepo.put(studio.state.room);
    studio.rename('改名');
    await studio.updateRoomMeta(studio.state.room.id, { favorite: true, categoryId: 'cat-home', tags: ['冬'] });
    studio.undo();
    expect(studio.state.room.name).not.toBe('改名');
    expect(studio.state.room.favorite).toBe(true);
    expect(studio.state.room.tags).toEqual(['冬']);
    await studio.updateRoomMeta(studio.state.room.id, { favorite: false, tags: [] });
    const saved = (await roomsRepo.get(studio.state.room.id))!;
    expect('favorite' in saved).toBe(false);
    expect('tags' in saved).toBe(false);
    expect(saved.categoryId).toBe('cat-home');
  });

  it('duplicates record their source and never share instance ids', async () => {
    const { studio } = studioWith();
    const src = studio.state.room;
    await roomsRepo.put({ ...src, favorite: true });
    const copy = (await studio.duplicateRoom(src.id, '雪夜版'))!;
    expect(copy.name).toBe('雪夜版');
    expect(copy.origin).toMatchObject({ kind: 'duplicate', from: src.id, name: src.name });
    expect(copy.favorite).toBeUndefined();
    const ids = new Set(src.furnitureInstances.map((i) => i.instanceId));
    expect(copy.furnitureInstances.some((i) => ids.has(i.instanceId))).toBe(false);
    expect((await roomsRepo.list()).length).toBe(2);
  });
});

describe('room snapshots', () => {
  it('restores a layout exactly, keeps the room id, and is one undo step', async () => {
    const { studio } = studioWith();
    const room = studio.state.room;
    await roomsRepo.put(room);
    const snap = (await studio.createSnapshot(room.id, '布置前'))!;
    expect(snap.snapshot).toMatchObject({ of: room.id, label: '布置前' });
    expect((await roomsRepo.list()).map((r) => r.id)).toEqual([room.id]);
    expect((await roomsRepo.list())[0].snapshots).toBe(1);

    const top = room.furnitureInstances.find((i) => !i.parentInstanceId)!;
    studio.select(top.instanceId);
    await studio.deleteSelected();
    expect(studio.state.room.furnitureInstances.length).toBeLessThan(room.furnitureInstances.length);
    const changed = studio.state.room.furnitureInstances;

    expect(await studio.restoreSnapshot(snap.id)).toBe(true);
    expect(studio.state.room.id).toBe(room.id);
    expect(studio.state.room.furnitureInstances).toEqual(room.furnitureInstances);
    const snaps = await roomsRepo.snapshots(room.id);
    expect(snaps.map((s) => s.label)).toEqual(['還原快照前', '布置前']);
    expect(snaps[0].count).toBe(changed.length);
    studio.undo();
    expect(studio.state.room.furnitureInstances).toEqual(changed);
  });

  it('caps manual snapshots, deletes them with the room, and turns one into a new room', async () => {
    const { studio, toasts } = studioWith();
    const room = studio.state.room;
    await roomsRepo.put(room);
    const other = createRoom('另一間');
    await roomsRepo.put(other);
    for (let i = 0; i < MAX_SNAPSHOTS; i++) await studio.createSnapshot(room.id);
    expect(await studio.createSnapshot(room.id)).toBeUndefined();
    expect(toasts.at(-1)).toMatch(/最多/);
    const [first] = await roomsRepo.snapshots(room.id);
    const asRoom = (await studio.duplicateRoom(first.id, '快照房'))!;
    expect(asRoom.snapshot).toBeUndefined();
    expect(asRoom.origin).toMatchObject({ kind: 'snapshot', from: room.id });
    await studio.deleteRoom(room.id);
    expect(await roomsRepo.snapshots(room.id)).toEqual([]);
    expect((await roomsRepo.list()).map((r) => r.name).sort()).toEqual(['另一間', '快照房'].sort());
  });

  it('shrinking a room offers a snapshot first and never drops furniture silently', async () => {
    const { studio } = studioWith(complexRoom(), 'snap');
    const room = studio.state.room;
    await roomsRepo.put(room);
    await studio.resize(4, 4);
    const snaps = await roomsRepo.snapshots(room.id);
    expect(snaps.length).toBe(1);
    expect(snaps[0].count).toBe(room.furnitureInstances.length);
    expect(studio.state.room.size).toEqual({ w: 4, d: 4 });
    studio.undo();
    expect(studio.state.room.furnitureInstances).toEqual(room.furnitureInstances);
  });
});
