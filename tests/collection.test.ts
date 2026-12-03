import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { FurnitureCatalog } from '../src/data/catalog';
import { db, kvGet } from '../src/data/db';
import { collectionsRepo, furnitureRepo } from '../src/data/repo';
import { sanitizeCollection, moveMember } from '../src/model/collection';
import { buildUsageIndex, busiestRoom } from '../src/data/furnitureUsage';
import { TRAITS, addedAt, matchesQuery, matchesTraits, type SearchContext } from '../src/data/furnitureSearch';
import { BUILT_IN_COLLECTIONS, USER_SERIES } from '../src/content/collections';
import { createRoom, newId } from '../src/model/room';
import type { FurnitureDefinition, RoomData } from '../src/model/types';
import { complexRoom } from './fixtures';

beforeEach(async () => {
  const d = await db();
  for (const s of ['furniture', 'collections', 'kv'] as const) await d.clear(s);
});

async function loaded() {
  const c = new FurnitureCatalog();
  await c.loadCustom();
  return c;
}

function custom(c: FurnitureCatalog, patch: Partial<FurnitureDefinition> = {}): FurnitureDefinition {
  const base = c.get('mfr-coffee-cup')!;
  return { ...JSON.parse(JSON.stringify(base)), id: newId('lab'), name: '自製杯子', collectionId: USER_SERIES.id, ...patch };
}

describe('series records', () => {
  it('sanitises series fields and keeps old records valid', () => {
    expect(sanitizeCollection({ id: 'old', name: '舊系列', color: '#123456', builtIn: false })).toEqual({ id: 'old', name: '舊系列', color: '#123456', builtIn: false });
    const c = sanitizeCollection({
      id: 's1', name: '  雪夜  ', color: 'red', builtIn: true, subtitle: 'VOL.01', description: 'x'.repeat(500), cover: 'img-a',
      items: ['a', 'a', '../bad', 'b'], archived: 'yes', version: '1.2', hacker: true,
    })!;
    expect(c).toMatchObject({ id: 's1', name: '雪夜', color: '#f4a7b9', builtIn: false, subtitle: 'VOL.01', cover: 'img-a', items: ['a', 'b'], version: '1.2' });
    expect(c.description!.length).toBe(400);
    expect('archived' in c).toBe(false);
    expect('hacker' in c).toBe(false);
    expect(sanitizeCollection({ id: 'bad id', name: 'x' })).toBeUndefined();
    expect(sanitizeCollection({ id: 'ok', name: '  ' })).toBeUndefined();
  });

  it('built-in series keep the game text; only the player presentation is stored', async () => {
    const c = await loaded();
    const snow = c.collection('snowview-inn')!;
    const first = c.seriesItems('snowview-inn')[0];
    await c.saveCollection({ ...snow, name: '改名', cover: 'img-cover', items: [c.seriesItems('snowview-inn')[3].id], archived: true });
    const stored = (await collectionsRepo.list()).find((x) => x.id === 'snowview-inn')!;
    expect(stored.name).toBe(BUILT_IN_COLLECTIONS.find((x) => x.id === 'snowview-inn')!.name);
    const again = await loaded();
    const s2 = again.collection('snowview-inn')!;
    expect(s2.builtIn).toBe(true);
    expect(s2.name).toBe('雪見溫泉旅館');
    expect(s2.cover).toBe('img-cover');
    expect(s2.archived).toBe(true);
    expect(again.liveCollections().some((x) => x.id === 'snowview-inn')).toBe(false);
    expect(again.seriesItems('snowview-inn')[1].id).toBe(first.id);
  });
});

describe('furniture collection', () => {
  it('archives built-in furniture in the player notes without touching the definition', async () => {
    const c = await loaded();
    const before = JSON.stringify(c.get('mfr-coffee-cup'));
    await c.archiveFurniture('mfr-coffee-cup', true);
    await c.setMeta('mfr-coffee-cup', { tags: [' 早餐 ', '早餐', '杯'] });
    expect(c.list().some((d) => d.id === 'mfr-coffee-cup')).toBe(false);
    expect(c.get('mfr-coffee-cup')).toBeDefined();
    expect(JSON.stringify(c.get('mfr-coffee-cup'))).toBe(before);
    expect(await kvGet('furnitureMeta', {})).toEqual({ 'mfr-coffee-cup': { archived: true, tags: ['早餐', '杯'] } });
    const again = await loaded();
    expect(again.isArchived('mfr-coffee-cup')).toBe(true);
    await again.archiveFurniture('mfr-coffee-cup', false);
    await again.setMeta('mfr-coffee-cup', { tags: [] });
    expect(await kvGet('furnitureMeta', {})).toEqual({});
    expect(again.list().some((d) => d.id === 'mfr-coffee-cup')).toBe(true);
  });

  it('series membership: extra members, order, removal never deletes furniture', async () => {
    const c = await loaded();
    const mine = custom(c);
    await c.saveCollection(USER_SERIES);
    await c.publish(mine);
    const s = await c.createCollection('早餐角落', '#e0a060');
    const own = custom(c, { collectionId: s.id, name: '自製吐司' });
    await c.publish(own);
    await c.addToSeries(s.id, ['mfr-coffee-cup', mine.id, 'missing-id']);
    expect(c.seriesItems(s.id).map((d) => d.id)).toEqual([own.id, 'mfr-coffee-cup', mine.id]);
    // the inventory reads the same list
    const moved = moveMember(c.collection(s.id)!, c.seriesItems(s.id), mine.id, -1);
    await c.saveCollection(moved);
    expect(c.seriesItems(s.id).map((d) => d.id)).toEqual([own.id, mine.id, 'mfr-coffee-cup']);

    expect(c.canRemoveFromSeries('my-first-room', 'mfr-coffee-cup')).toBe(false);
    expect(await c.removeFromSeries('my-first-room', 'mfr-coffee-cup')).toBe(false);
    expect(await c.removeFromSeries(s.id, 'mfr-coffee-cup')).toBe(true);
    expect(await c.removeFromSeries(s.id, own.id)).toBe(true);
    expect(c.get(own.id)!.collectionId).toBe(USER_SERIES.id);
    expect(c.get('mfr-coffee-cup')!.collectionId).toBe('my-first-room');
    expect(c.seriesItems(s.id).map((d) => d.id)).toEqual([mine.id]);
    expect((await furnitureRepo.list()).map((d) => d.id).sort()).toEqual([mine.id, own.id].sort());
  });

  it('merges a custom series into another and deletes the empty source', async () => {
    const c = await loaded();
    const a = await c.createCollection('A', '#111111');
    const b = await c.createCollection('B', '#222222');
    const inA = custom(c, { collectionId: a.id });
    const inB = custom(c, { collectionId: b.id });
    await c.publish(inA);
    await c.publish(inB);
    await c.addToSeries(a.id, ['mfr-kettle']);
    await c.mergeSeries(a.id, b.id);
    expect(c.collection(a.id)).toBeUndefined();
    expect((await collectionsRepo.list()).some((x) => x.id === a.id)).toBe(false);
    expect(c.seriesItems(b.id).map((d) => d.id).sort()).toEqual([inB.id, 'mfr-kettle', inA.id].sort());
    expect(c.get(inA.id)!.collectionId).toBe(b.id);
    expect(c.get('mfr-kettle')!.collectionId).toBe('my-first-room');
    await expect(c.deleteCollection(b.id)).rejects.toThrow();
  });

  it('duplicates built-in furniture as a new custom definition', async () => {
    const c = await loaded();
    const before = JSON.stringify(c.get('mfr-floor-lamp'));
    const copy = (await c.duplicateDefinition('mfr-floor-lamp'))!;
    expect(copy.id).not.toBe('mfr-floor-lamp');
    expect(copy.collectionId).toBe(USER_SERIES.id);
    expect(c.isBuiltIn(copy.id)).toBe(false);
    expect(JSON.stringify(c.get('mfr-floor-lamp'))).toBe(before);
    expect((await furnitureRepo.list()).map((d) => d.id)).toEqual([copy.id]);
    expect(c.collection(USER_SERIES.id)).toBeDefined();
  });
});

describe('collection data in world backups', () => {
  it('series fields, built-in presentation and the player notes survive a backup round trip', async () => {
    const c = await loaded();
    const s = await c.createCollection('早餐角落', '#e0a060');
    await c.saveCollection({ ...c.collection(s.id)!, subtitle: 'VOL.02', description: '早晨的桌子', version: '1.1', items: ['mfr-kettle'] });
    await c.saveCollection({ ...c.collection('warm-christmas')!, archived: true });
    await c.setMeta('mfr-kettle', { tags: ['早餐'] });
    await c.archiveFurniture('mfr-bed', true);
    const { readWorld, buildBackup, parseBackup, restoreReplace } = await import('../src/data/backup');
    const { zip } = await buildBackup(await readWorld());
    const d = await db();
    await d.clear('collections');
    await d.clear('kv');
    const p = await parseBackup(zip, { furniture: (id) => c.isBuiltIn(id), material: () => true, exterior: () => true });
    expect(p.problems.filter((x) => x.level === 'error')).toEqual([]);
    await restoreReplace(p.world!);
    const again = await loaded();
    expect(again.collection(s.id)).toMatchObject({ name: '早餐角落', subtitle: 'VOL.02', description: '早晨的桌子', version: '1.1', items: ['mfr-kettle'] });
    expect(again.collection('warm-christmas')).toMatchObject({ builtIn: true, name: '暖木聖誕小屋', archived: true });
    expect(again.meta('mfr-kettle').tags).toEqual(['早餐']);
    expect(again.isArchived('mfr-bed')).toBe(true);
    expect(again.seriesItems(s.id).map((x) => x.id)).toEqual(['mfr-kettle']);
  });
});

describe('usage index', () => {
  it('counts per room, keeps snapshots apart and finds the demo room', () => {
    const a = complexRoom();
    a.name = '雪見溫泉旅館';
    const b = createRoom('聖誕小屋');
    b.furnitureInstances = [{ instanceId: 'x1', furnitureId: 'mfr-bookcase', rotation: 0, position: { x: 0, y: 0, z: 0 } }];
    const snap: RoomData = { ...a, id: 'snap1', snapshot: { of: a.id, at: 1 } };
    const idx = buildUsageIndex([a, b, snap]);
    const books = idx.get('mfr-bookcase')!;
    expect(books.rooms).toEqual([{ roomId: a.id, name: '雪見溫泉旅館', count: 2 }, { roomId: b.id, name: '聖誕小屋', count: 1 }]);
    expect(books.total).toBe(3);
    expect(books.snapshots).toBe(1);
    expect(idx.get('nothing')).toBeUndefined();
    expect(busiestRoom(idx, ['mfr-bookcase', 'mfr-loveseat'])).toBe(a.id);
  });
});

describe('search and filters', () => {
  it('matches name, series, size, colour, tags and placement; filters by traits', async () => {
    const c = await loaded();
    await c.setMeta('mfr-floor-lamp', { tags: ['閱讀角'] });
    const ctx: SearchContext = { collections: c.collections, userTags: (id) => c.meta(id).tags ?? [] };
    const find = (q: string) => c.list().filter((d) => matchesQuery(d, q, ctx)).map((d) => d.id);
    expect(find('閱讀角')).toEqual(['mfr-floor-lamp']);
    expect(find('雪見溫泉旅館').length).toBe(c.seriesItems('snowview-inn').length);
    expect(find('積木 1x1')).toContain('blk-plate');
    const lamp = c.get('mfr-floor-lamp')!;
    if (lamp.variants[1]?.name) expect(find(lamp.variants[1].name)).toContain('mfr-floor-lamp');
    expect(find('壁掛').every((id) => c.get(id)!.placementType === 'wall' || c.get(id)!.category === 'wall' || /壁掛/.test(c.get(id)!.name + c.get(id)!.tags.join()))).toBe(true);

    const plates = c.list().filter((d) => matchesTraits(d, ['plate'])).map((d) => d.id);
    expect(plates).toEqual(expect.arrayContaining(['blk-plate', 'blk-long-plate', 'blk-big-plate']));
    expect(plates).not.toContain('mfr-floor-lamp');
    for (const d of c.list().filter((x) => matchesTraits(x, ['multiSurface']))) expect(d.surfaces.length).toBeGreaterThan(1);
    expect(TRAITS.find((t) => t.id === 'functional')!.reserved).toBe(true);
  });

  it('recently added: custom by creation time, built-in by series release', async () => {
    const c = await loaded();
    const mine = custom(c, { createdAt: Date.UTC(2027, 0, 1) });
    expect(addedAt(mine, false, c.collections)).toBe(Date.UTC(2027, 0, 1));
    expect(addedAt(c.get('onsen-kotatsu')!, true, c.collections)).toBe(c.collection('snowview-inn')!.releasedAt);
  });
});
