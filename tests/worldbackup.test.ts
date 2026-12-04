import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, kvGet, type RecordStore } from '../src/data/db';
import {
  BACKUP_FORMAT_VERSION, WHOLE_FORMAT_VERSION, buildBackup, canReplace, parseBackup, readWorld, restoreMerge, RestoreError, type KnownContent, type WorldSnapshot,
} from '../src/data/backup';
import { COPY_SUFFIX, mergeTotals, mergeWorlds, remapStrings, selectWorld } from '../src/data/worldMerge';
import { CLEAN_GRACE_MS, cleanUnused, findUnused, readIndex, worldUsage, backupReminder, USAGE_KINDS } from '../src/data/worldCare';
import { unzip, zipStore } from '../src/lab/zip';
import { PNG_1PX } from './legacy/samples';

type Rec = Record<string, unknown>;
const bytes = (n: number) => { const b = new Uint8Array(PNG_1PX.length + 1); b.set(PNG_1PX); b[b.length - 1] = n; return b; };
const asset = (id: string, n: number, createdAt = 1) => ({ id, type: 'image/png', createdAt, bytes: bytes(n) });
const empty = (): Record<RecordStore, Rec[]> => ({ rooms: [], furniture: [], collections: [], materials: [], drafts: [], blueprints: [], photos: [] });

function room(id: string, name: string, items: Array<[string, string, string?]>, extra: Rec = {}): Rec {
  return {
    id, schemaVersion: 1, name, size: { w: 6, d: 6 },
    floorData: { tiles: Array(36).fill('mat.floor1') }, wallData: { left: { wallpaper: 'mfr-wall-cream', visible: true }, right: { wallpaper: 'mat.paper', visible: true }, height: 4 },
    furnitureInstances: items.map(([instanceId, furnitureId, parentInstanceId]) => ({ instanceId, furnitureId, rotation: 0, position: { x: 1, y: 1, z: 0 }, ...(parentInstanceId ? { parentInstanceId, surfaceId: 'top' } : {}) })),
    environmentSettings: { background: '#ffffff' }, createdAt: 1, updatedAt: 2, ...extra,
  };
}
const chair = (name = '椅子', art = 'img-chair') => ({ id: 'user.chair', name, collectionId: 'col.mine', art: { kind: 'image', views: [{ assetId: art }] }, updatedAt: 1 });

function currentWorld(): WorldSnapshot {
  const records = empty();
  records.rooms = [room('room_a', '客廳', [['i1', 'user.chair'], ['i2', 'mfr-cup', 'i1']], { thumbnail: 'asset_cover' })];
  records.furniture = [chair()];
  records.materials = [{ id: 'mat.floor1', name: '木地板', assetId: 'img-floor' }, { id: 'mat.paper', name: '壁紙', assetId: 'img-paper' }];
  records.collections = [{ id: 'col.mine', name: '我的系列', color: '#ffcc00', builtIn: false, items: ['user.chair'] }];
  records.blueprints = [{ id: 'bp_1', name: '一張椅子', version: 1, items: [{ key: 'a', furnitureId: 'user.chair' }], dependencies: [{ furnitureId: 'user.chair', name: '椅子', collectionId: 'col.mine' }] }];
  records.photos = [{ id: 'photo_1', name: '照片', image: 'ph-img', thumb: 'ph-th', room: { id: 'room_a', name: '客廳' } }];
  return {
    records,
    kv: [['favorites', ['user.chair']], ['roomCategories', [{ id: 'cat-home', name: '住宅', icon: 'home' }]], ['furnitureMeta', { 'user.chair': { tags: ['木'] } }], ['lastRoom', 'room_a'], ['thumb:room_a', 'data:x']],
    assets: [asset('img-chair', 1), asset('img-floor', 2), asset('img-paper', 3), asset('asset_cover', 4), asset('ph-img', 5), asset('ph-th', 6)],
  };
}

function backupWorld(): WorldSnapshot {
  const w = currentWorld();
  const R = w.records;
  // room_a was rearranged; room_b is new and uses the changed chair and a new table
  R.rooms[0] = room('room_a', '客廳', [['i1', 'user.chair'], ['i2', 'mfr-cup', 'i1'], ['i3', 'user.table']], { thumbnail: 'asset_cover' });
  R.rooms.push(room('room_b', '書房', [['j1', 'user.chair'], ['j2', 'user.table']]));
  R.rooms.push(room('snap_1', '客廳', [['i1', 'user.chair']], { snapshot: { of: 'room_a', at: 5 } }));
  R.furniture = [chair('高腳椅', 'img-chair'), { id: 'user.table', name: '桌子', collectionId: 'col.mine', art: { kind: 'image', views: [{ assetId: 'asset_table' }] }, updatedAt: 1 }];
  R.collections = [{ id: 'col.mine', name: '我的系列', color: '#ffcc00', builtIn: false, items: ['user.chair'] }];
  R.blueprints.push({ id: 'bp_2', name: '桌椅', version: 2, family: 'bp_1', items: [{ key: 'a', furnitureId: 'user.chair' }, { key: 'b', furnitureId: 'user.table' }], dependencies: [{ furnitureId: 'user.chair', name: '高腳椅' }], cover: 'asset_bpcover' });
  R.photos.push({ id: 'photo_2', name: '書房照', image: 'ph2-img', thumb: 'ph2-th', room: { id: 'room_a', name: '客廳' } });
  R.drafts = [{ id: 'draft_1', kind: 'furniture', publishedId: 'user.chair', data: { id: 'user.chair', collectionId: 'col.mine' }, savedAt: 3 }];
  w.kv = [['favorites', ['user.table', 'user.chair']], ['roomCategories', [{ id: 'cat-home', name: 'Home', icon: 'home' }, { id: 'cat-x', name: '新分類', icon: 'star' }]], ['furnitureMeta', { 'user.chair': { tags: ['新'] }, 'user.table': { tags: ['桌'] } }], ['lastRoom', 'room_b'], ['thumb:room_a', 'data:old'], ['photoPrefs', { style: 'card' }]];
  w.assets = [
    asset('img-chair', 1), // same id, same picture
    asset('img-floor', 9), // same id, DIFFERENT picture
    asset('img-paper', 3),
    asset('asset_cover', 4),
    asset('ph-img', 5), asset('ph-th', 6),
    asset('asset_table', 2), // new id, same bytes as current img-floor
    asset('asset_bpcover', 10), asset('ph2-img', 11), asset('ph2-th', 12),
  ];
  // the changed floor picture is referenced by the material (still the same id in the backup)
  return w;
}

describe('merge (STAGE 4.6)', () => {
  it('adds new things, skips identical ones and keeps both versions of changed ones with every reference rewritten', async () => {
    const cur = currentWorld();
    const { add, report } = await mergeWorlds(cur, backupWorld(), 'keepBoth');
    const ids = (s: RecordStore) => add.records[s].map((r) => r.id);

    // rooms: room_a changed → copy with marked name; room_b new; snapshot follows the copy
    expect(ids('rooms').sort()).toEqual(['room_a-r2', 'room_b', 'snap_1']);
    const copyA = add.records.rooms.find((r) => r.id === 'room_a-r2')!;
    expect(copyA.name).toBe(`客廳${COPY_SUFFIX}`);
    const inst = copyA.furnitureInstances as Rec[];
    expect(inst.map((i) => i.instanceId)).toEqual(['i1', 'i2', 'i3']);
    expect(inst[1]).toMatchObject({ parentInstanceId: 'i1', surfaceId: 'top', furnitureId: 'mfr-cup' });
    expect(inst[0].furnitureId).toBe('user.chair-r2');
    expect((add.records.rooms.find((r) => r.id === 'snap_1')!.snapshot as Rec).of).toBe('room_a-r2');

    // furniture: changed chair kept twice; the backup's rooms / blueprints / drafts use its copy
    expect(ids('furniture').sort()).toEqual(['user.chair-r2', 'user.table']);
    expect(add.records.furniture.find((f) => f.id === 'user.chair-r2')!.name).toBe(`高腳椅${COPY_SUFFIX}`);
    const roomB = add.records.rooms.find((r) => r.id === 'room_b')!;
    expect((roomB.furnitureInstances as Rec[]).map((i) => i.furnitureId)).toEqual(['user.chair-r2', 'user.table']);
    const bp2 = add.records.blueprints.find((b) => b.id === 'bp_2')!;
    expect((bp2.items as Rec[]).map((i) => i.furnitureId)).toEqual(['user.chair-r2', 'user.table']);
    expect((bp2.dependencies as Rec[])[0].furnitureId).toBe('user.chair-r2');
    expect(bp2.family).toBe('bp_1');
    expect(add.records.drafts[0]).toMatchObject({ publishedId: 'user.chair-r2', data: { id: 'user.chair-r2' } });

    // identical series / blueprint / photo are not duplicated; the new photo points at the copy
    expect(ids('collections')).toEqual([]);
    expect(ids('blueprints')).toEqual(['bp_2']);
    expect(ids('photos')).toEqual(['photo_2']);
    expect((add.records.photos[0].room as Rec).id).toBe('room_a-r2');

    // images: identical skipped, same picture under another id reused, clashing id renamed
    const addedAssets = add.assets.map((a) => a.id);
    expect(addedAssets).not.toContain('img-chair');
    expect(addedAssets).not.toContain('asset_table');
    expect(add.records.furniture.find((f) => f.id === 'user.table')!.art).toEqual({ kind: 'image', views: [{ assetId: 'img-floor' }] });
    const renamed = add.assets.find((a) => a.bytes[a.bytes.length - 1] === 9)!;
    expect(renamed.id).not.toBe('img-floor');
    expect(report.stats.assets).toMatchObject({ copied: 1 });

    // settings: lists joined (ids mapped), categories added, meta gains missing entries, local state kept
    const kv = new Map(add.kv);
    expect(kv.get('favorites')).toEqual(['user.chair', 'user.table', 'user.chair-r2']);
    expect(kv.get('roomCategories')).toEqual([{ id: 'cat-home', name: '住宅', icon: 'home' }, { id: 'cat-x', name: '新分類', icon: 'star' }]);
    expect(kv.get('furnitureMeta')).toEqual({ 'user.chair': { tags: ['木'] }, 'user.chair-r2': { tags: ['新'] }, 'user.table': { tags: ['桌'] } });
    expect(kv.has('lastRoom')).toBe(false);
    expect(kv.get('thumb:room_a-r2')).toBe('data:old');
    expect(kv.has('thumb:room_a')).toBe(false);
    expect(kv.get('photoPrefs')).toEqual({ style: 'card' });

    expect(report.copies.map((c) => `${c.kind}:${c.from}>${c.to}`).sort()).toEqual(['furniture:user.chair>user.chair-r2', 'materials:mat.floor1>mat.floor1-r2', 'rooms:room_a>room_a-r2']);
    // the backup's floor uses a different picture → it is a different floor, kept as a copy that the copied room uses
    const floor = add.records.materials.find((m) => m.id === 'mat.floor1-r2')!;
    expect(floor.assetId).toBe(renamed.id);
    expect((copyA.floorData as { tiles: string[] }).tiles[0]).toBe('mat.floor1-r2');
    expect(mergeTotals(report)).toMatchObject({ copied: 3 });
  });

  it('keep current: changed things are not added and new things use the current versions', async () => {
    const { add, report } = await mergeWorlds(currentWorld(), backupWorld(), 'keepCurrent');
    expect(add.records.rooms.map((r) => r.id).sort()).toEqual(['room_b', 'snap_1']);
    expect((add.records.rooms.find((r) => r.id === 'snap_1')!.snapshot as Rec).of).toBe('room_a');
    expect((add.records.rooms.find((r) => r.id === 'room_b')!.furnitureInstances as Rec[])[0].furnitureId).toBe('user.chair');
    expect(add.records.furniture.map((f) => f.id)).toEqual(['user.table']);
    expect(report.copies).toEqual([]);
    expect(mergeTotals(report).kept).toBe(3);
  });

  it('merging a world into itself adds nothing', async () => {
    const { add, report } = await mergeWorlds(currentWorld(), currentWorld());
    for (const s of Object.keys(add.records) as RecordStore[]) expect(add.records[s]).toEqual([]);
    expect(add.assets).toEqual([]);
    expect(mergeTotals(report).added).toBe(0);
  });

  it('remapping never touches object keys', () => {
    expect(remapStrings({ a: 'x', x: ['x', 'y'] }, new Map([['x', 'z']]))).toEqual({ a: 'z', x: ['z', 'y'] });
  });
});

describe('selection', () => {
  it('a room brings its custom furniture, series, floors, snapshots, cover and thumbnail', () => {
    const w = backupWorld();
    const part = selectWorld(w, { rooms: ['room_b'], collections: [], blueprints: [], photos: false, settings: false }, w.assets.map((a) => a.id));
    expect(part.records.rooms.map((r) => r.id)).toEqual(['room_b']);
    expect(part.records.furniture.map((f) => f.id).sort()).toEqual(['user.chair', 'user.table']);
    expect(part.records.collections.map((c) => c.id)).toEqual(['col.mine']);
    expect(part.records.materials.map((m) => m.id).sort()).toEqual(['mat.floor1', 'mat.paper']);
    expect(part.records.photos).toEqual([]);
    expect([...part.assetIds].sort()).toEqual(['asset_table', 'img-chair', 'img-floor', 'img-paper']);
    expect(part.kv.map(([k]) => k)).toEqual(['roomCategories']);
    expect(part.auto).toMatchObject({ furniture: 2, materials: 2, collections: 1 });

    const a = selectWorld(w, { rooms: ['room_a'], collections: [], blueprints: ['bp_2'], photos: true, settings: true }, w.assets.map((x) => x.id));
    expect(a.records.rooms.map((r) => r.id)).toEqual(['room_a', 'snap_1']);
    expect(a.records.photos.length).toBe(2);
    expect(a.assetIds.has('asset_cover')).toBe(true);
    expect(a.assetIds.has('asset_bpcover')).toBe(true);
    expect(a.kv.map(([k]) => k)).toContain('thumb:room_a');
    expect(a.kv.map(([k]) => k)).toContain('favorites');
  });

  it('a series brings its members', () => {
    const w = backupWorld();
    const part = selectWorld(w, { rooms: [], collections: ['col.mine'], blueprints: [], photos: false, settings: false }, w.assets.map((a) => a.id));
    expect(part.records.furniture.map((f) => f.id).sort()).toEqual(['user.chair', 'user.table']);
    expect(part.records.rooms).toEqual([]);
  });
});

// ------------------------------------------------------------------ with IndexedDB

const known: KnownContent = { furniture: (id) => id.startsWith('mfr-'), material: () => true, exterior: () => true };

async function clearAll() {
  const d = await db();
  for (const s of ['rooms', 'furniture', 'collections', 'materials', 'drafts', 'blueprints', 'photos', 'kv', 'assets'] as const) await d.clear(s);
}
async function writeWorld(w: WorldSnapshot) {
  const d = await db();
  for (const s of Object.keys(w.records) as RecordStore[]) for (const r of w.records[s]) await d.put(s, r as never);
  for (const [k, v] of w.kv) await d.put('kv', v, k);
  for (const a of w.assets) await d.put('assets', { id: a.id, blob: new Blob([a.bytes as BlobPart], { type: a.type }), type: a.type, createdAt: a.createdAt });
}

describe('backup modes and merge restore', () => {
  beforeEach(clearAll);

  it('light leaves out album photos; selective is format 2 and can only be merged', async () => {
    await writeWorld(currentWorld());
    const w = await readWorld();
    const full = await buildBackup(w);
    expect(full.manifest.formatVersion).toBe(WHOLE_FORMAT_VERSION);
    expect(full.manifest.included).toMatchObject({ photos: true, thumbnails: true });
    const light = await buildBackup(w, { mode: 'light' });
    expect(light.manifest.counts.photos).toBe(0);
    expect(light.manifest.assets.map((a) => a.id)).not.toContain('ph-img');
    expect(light.manifest.included).toMatchObject({ photos: false, thumbnails: false, settings: true });

    const part = await buildBackup(w, { mode: 'selective', selection: { rooms: ['room_a'], collections: [], blueprints: [], photos: false, settings: false } });
    expect(part.manifest.formatVersion).toBe(BACKUP_FORMAT_VERSION);
    expect(part.manifest.mode).toBe('selective');
    expect(part.manifest.counts).toMatchObject({ rooms: 1, furniture: 1, photos: 0, blueprints: 0 });
    const p = await parseBackup(part.zip, known);
    expect(p.fatal).toBeUndefined();
    expect(canReplace(p)).toBe(false);
    expect(canReplace(await parseBackup(full.zip, known))).toBe(true);

    // a format newer than this game: refused, nothing written
    const newer = zipStore((await unzip(full.zip)).map((e) => {
      if (e.path !== 'manifest.json') return e;
      const m = JSON.parse(new TextDecoder().decode(e.data));
      m.formatVersion = BACKUP_FORMAT_VERSION + 1;
      return { path: e.path, data: new TextEncoder().encode(JSON.stringify(m)) };
    }));
    expect((await parseBackup(newer, known)).fatal).toMatch(/較新/);
  });

  it('merge restore adds in one transaction; a clash aborts everything', async () => {
    await writeWorld(currentWorld());
    const before = await readWorld();
    const { add } = await mergeWorlds(before, backupWorld());
    await restoreMerge(add);
    const after = await readWorld();
    expect(after.records.rooms.map((r) => r.id).sort()).toEqual(['room_a', 'room_a-r2', 'room_b', 'snap_1']);
    expect(after.records.rooms.find((r) => r.id === 'room_a')).toEqual(before.records.rooms[0]);
    expect(await kvGet('lastRoom', '')).toBe('room_a');
    expect((await kvGet<string[]>('favorites', [])).length).toBe(3);

    // the same plan again: every id now exists → the whole write is refused, nothing changes
    await expect(restoreMerge(add)).rejects.toBeInstanceOf(RestoreError);
    const again = await readWorld();
    expect(again.records.rooms.length).toBe(after.records.rooms.length);
    expect(again.assets.length).toBe(after.assets.length);
  });
});

describe('storage care', () => {
  beforeEach(clearAll);

  it('cleanup removes only images nothing refers to (old enough) and thumbnails of deleted rooms', async () => {
    const w = currentWorld();
    const old = Date.now() - CLEAN_GRACE_MS * 2;
    w.records.drafts = [{ id: 'draft_1', kind: 'furniture', data: { id: 'user.x', art: { views: [{ assetId: 'only-draft' }] } }, savedAt: 1 }];
    w.records.rooms.push(room('snap_9', 'old', [], { snapshot: { of: 'room_a', at: 1 }, thumbnail: 'only-snapshot' }));
    w.records.furniture.push({ id: 'user.old', name: '封存', art: { views: [{ assetId: 'only-archived' }] } });
    w.kv.push(['furnitureMeta', { 'user.old': { archived: true } }], ['installedPacks', [{ id: 'p', cover: 'only-pack' }]], ['thumb:room_gone', 'data:gone']);
    w.assets = w.assets.map((a) => ({ ...a, createdAt: old }));
    w.assets.push(asset('only-draft', 20, old), asset('only-snapshot', 21, old), asset('only-archived', 22, old), asset('only-pack', 23, old));
    w.assets.push(asset('unused-old', 30, old), asset('unused-new', 31, Date.now()));
    await writeWorld(w);

    const index = await readIndex();
    const unused = findUnused(index);
    expect(unused.assets.map((a) => a.id)).toEqual(['unused-old']);
    expect(unused.thumbs).toEqual(['thumb:room_gone']);

    const usage = worldUsage(index);
    expect(usage.total).toBe(USAGE_KINDS.reduce((s, k) => s + usage.bytes[k], 0));
    expect(usage.bytes.photos).toBeGreaterThan(bytes(5).length * 2 - 1);
    expect(usage.bytes.unused).toBe(bytes(30).length + bytes(31).length);
    expect(usage.counts).toMatchObject({ rooms: 1, snapshots: 1, photos: 1, drafts: 1 });

    const removed = await cleanUnused();
    expect(removed.assets.map((a) => a.id)).toEqual(['unused-old']);
    const after = await readIndex();
    expect(after.assets.map((a) => a.id)).not.toContain('unused-old');
    for (const id of ['unused-new', 'only-draft', 'only-snapshot', 'only-archived', 'only-pack', 'ph-img', 'asset_cover']) expect(after.assets.map((a) => a.id)).toContain(id);
    expect(after.kv.map(([k]) => k)).not.toContain('thumb:room_gone');
    expect(after.kv.map(([k]) => k)).toContain('thumb:room_a');
  });

  it('the backup reminder is quiet unless the last full backup is old and much changed', () => {
    const w = currentWorld();
    const idx = { records: w.records, kv: w.kv, assets: [] };
    const now = Date.UTC(2026, 11, 1);
    expect(backupReminder(idx, now - 1000, now)).toBe(false);
    for (let i = 0; i < 6; i++) idx.records.rooms.push(room(`r${i}`, 'x', [], { updatedAt: now }));
    expect(backupReminder(idx, now - 40 * 86400000, now)).toBe(true);
    expect(backupReminder(idx, now - 3 * 86400000, now)).toBe(false);
    expect(backupReminder(idx, 0, now)).toBe(true);
  });
});
