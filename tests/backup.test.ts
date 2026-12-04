import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, kvSet } from '../src/data/db';
import { roomsRepo, furnitureRepo, collectionsRepo, draftsRepo } from '../src/data/repo';
import { FurnitureCatalog } from '../src/data/catalog';
import { sampleRoom } from '../src/content/rooms/seed';
import {
  BACKUP_FORMAT_VERSION, WHOLE_FORMAT_VERSION, buildBackup, parseBackup, readWorld, restoreReplace, RestoreError, type KnownContent, type WorldSnapshot,
} from '../src/data/backup';
import { unzip, zipStore } from '../src/lab/zip';
import { checkFurnitureDefinition } from '../src/model/furnitureSchema';
import { blueprintsRepo } from '../src/data/blueprints';
import { sampleBlueprints } from '../src/content/blueprints';
import { ROOM_STAGE1, ROOM_STAGE2, FURNITURE_V1, COLLECTION_V1, DRAFT_V1, PNG_1PX } from './legacy/samples';

const catalog = new FurnitureCatalog();
const known: KnownContent = { furniture: (id) => catalog.isBuiltIn(id), material: () => true, exterior: () => true };
const png = () => new Blob([PNG_1PX], { type: 'image/png' });
const LEGACY_IMG = 'img-legacy0000000000000000000000000';
const SAMPLE = sampleRoom();

/** Writes the legacy samples RAW (as an older version left them). */
async function legacyWorld() {
  const d = await db();
  for (const s of ['rooms', 'furniture', 'collections', 'materials', 'drafts', 'blueprints', 'photos', 'kv', 'assets'] as const) await d.clear(s);
  await d.put('rooms', ROOM_STAGE1 as never);
  await d.put('rooms', ROOM_STAGE2 as never);
  await d.put('rooms', SAMPLE);
  await d.put('furniture', FURNITURE_V1 as never);
  await d.put('collections', COLLECTION_V1);
  await d.put('drafts', DRAFT_V1 as never);
  await d.put('assets', { id: LEGACY_IMG, blob: png(), type: 'image/png', createdAt: 1 });
  await d.put('assets', { id: 'asset_cover_1', blob: png(), type: 'image/png', createdAt: 2 });
  await d.put('assets', { id: 'asset_orphan', blob: png(), type: 'image/png', createdAt: 3 });
  await kvSet('favorites', ['mfr-bed', 'user.legacy-chair']);
  await kvSet('lastRoom', 'room_legacy_s2');
  await kvSet('thumb:room_legacy_s2', 'data:image/webp;base64,AAAA');
}

async function rezip(zip: Uint8Array, edit: (path: string, data: Uint8Array) => Uint8Array | null, extra: Array<{ path: string; data: Uint8Array }> = []) {
  const out = [];
  for (const e of await unzip(zip)) {
    const data = edit(e.path, e.data);
    if (data) out.push({ path: e.path, data });
  }
  return zipStore([...out, ...extra]);
}

beforeEach(legacyWorld);

describe('legacy data samples', () => {
  it('old rooms open through the migration, repaired not dropped', async () => {
    const r = (await roomsRepo.get('room_legacy_s1'))!;
    expect(r.schemaVersion).toBe(1);
    expect(r.floorData.tiles).toHaveLength(36);
    expect(r.wallData.right.visible).toBe(false);
    expect(r.environmentSettings.background).toMatch(/^#/);
    expect((r as unknown as Record<string, unknown>).oldField).toBeUndefined();
    expect(r.furnitureInstances.map((i) => i.instanceId)).toEqual(['i1', 'i2', 'i3']);
    expect(r.furnitureInstances[1].parentInstanceId).toBe('i1');
    expect(r.furnitureInstances[2].parentInstanceId).toBeUndefined();
    const r2 = (await roomsRepo.get('room_legacy_s2'))!;
    expect(r2).toEqual(ROOM_STAGE2);
  });
  it('schema 1 lab furniture still loads', async () => {
    const { value } = checkFurnitureDefinition((await furnitureRepo.list())[0]);
    expect(value?.id).toBe('user.legacy-chair');
    expect(value?.availableRotations).toEqual([0]);
  });
});

describe('world backup', () => {
  it('blueprints (STAGE 4.4) travel with the backup; older backups without them still restore', async () => {
    const bp = { ...sampleBlueprints()[1], id: 'bp_mine', cover: 'asset_cover_1', favorite: true, createdAt: 5, updatedAt: 6 };
    await blueprintsRepo.put(bp);
    const { zip, manifest } = await buildBackup(await readWorld());
    expect(manifest.counts.blueprints).toBe(1);
    await blueprintsRepo.delete('bp_mine');
    const p = await parseBackup(zip, known);
    expect(p.problems.filter((x) => x.level === 'error')).toEqual([]);
    await restoreReplace(p.world!);
    expect(await blueprintsRepo.get('bp_mine')).toEqual(bp);

    // an older backup: no blueprints file and a manifest that never listed it
    const old = await rezip(zip, (path, data) => {
      if (path === 'data/blueprints.json') return null;
      if (path !== 'manifest.json') return data;
      const m = JSON.parse(new TextDecoder().decode(data));
      delete m.files['data/blueprints.json'];
      delete m.counts.blueprints;
      return new TextEncoder().encode(JSON.stringify(m));
    });
    const q = await parseBackup(old, known);
    expect(q.fatal).toBeUndefined();
    expect(q.counts.blueprints).toBe(0);
    expect(q.counts.rooms).toBe(3);
  });

  it('round-trips the whole world (full mode)', async () => {
    const before = await readWorld();
    const { zip, manifest } = await buildBackup(before);
    expect(manifest.formatVersion).toBe(WHOLE_FORMAT_VERSION);
    expect(manifest.counts).toMatchObject({ rooms: 3, furniture: 1, collections: 1, drafts: 1, assets: 3, kv: 3 });
    expect(manifest.dependencies.furniture).toContain('mfr-bed');
    expect(manifest.dependencies.furniture).not.toContain('user.legacy-chair');

    const p = await parseBackup(zip, known);
    expect(p.fatal).toBeUndefined();
    expect(p.problems.filter((x) => x.level === 'error')).toEqual([]);
    expect(p.counts).toEqual(manifest.counts);

    // change the live world, then restore
    await roomsRepo.delete('room_legacy_s2');
    await roomsRepo.put({ ...sampleRoom(), id: 'room_after', name: '之後才有' });
    await restoreReplace(p.world!);
    const after = await readWorld();
    expect(after.records.rooms.map((r) => r.id).sort()).toEqual(before.records.rooms.map((r) => r.id).sort());
    expect(await roomsRepo.get(SAMPLE.id)).toEqual(SAMPLE);
    expect(await roomsRepo.get('room_after')).toBeUndefined();
    expect(await roomsRepo.get('room_legacy_s2')).toEqual(ROOM_STAGE2);
    expect(after.kv).toEqual(before.kv);
    expect(after.assets.map((a) => [a.id, a.bytes.length])).toEqual(before.assets.map((a) => [a.id, a.bytes.length]));
    expect((await collectionsRepo.list())[0]).toEqual(COLLECTION_V1);
    expect((await draftsRepo.get('draft_old'))?.data.id).toBe('draft.legacy');
    const cat = new FurnitureCatalog();
    await cat.loadCustom();
    expect(cat.get('user.legacy-chair')?.name).toBe('舊椅子');
  });

  it('light mode leaves out automatic thumbnails and unused images', async () => {
    const { manifest } = await buildBackup(await readWorld(), { mode: 'light' });
    expect(manifest.assets.map((a) => a.id).sort()).toEqual(['asset_cover_1', LEGACY_IMG]);
    expect(manifest.counts.kv).toBe(2);
  });

  it('refuses a corrupted backup and writes nothing', async () => {
    const { zip } = await buildBackup(await readWorld());
    const bad = await rezip(zip, (path, data) => {
      if (path !== 'data/rooms.json') return data;
      const c = data.slice(); c[10] ^= 1; return c;
    });
    const p = await parseBackup(bad, known);
    expect(p.fatal).toMatch(/損毀.*rooms/);
    expect(p.world).toBeUndefined();
    expect((await parseBackup(new Uint8Array([1, 2, 3]), known)).fatal).toMatch(/不是/);
  });

  it('refuses a newer format without changing it', async () => {
    const { zip } = await buildBackup(await readWorld());
    const newer = await rezip(zip, (path, data) => {
      if (path !== 'manifest.json') return data;
      const m = JSON.parse(new TextDecoder().decode(data));
      m.formatVersion = BACKUP_FORMAT_VERSION + 1; m.gameVersion = '9.0.0';
      return new TextEncoder().encode(JSON.stringify(m));
    });
    const p = await parseBackup(newer, known);
    expect(p.fatal).toMatch(/較新的版本（9\.0\.0）/);
  });

  it('skips bad records and hostile paths, keeps the rest', async () => {
    const w = await readWorld();
    w.records.rooms.push({ ...sampleRoom(), id: 'room_huge', size: { w: 999, d: 2 } } as never);
    w.records.furniture.push({ ...FURNITURE_V1, id: 'mfr-bed' } as never);
    const { zip } = await buildBackup(w);
    const evil = await rezip(zip, (_, d) => d, [{ path: '../../evil.json', data: new TextEncoder().encode('{}') }]);
    const p = await parseBackup(evil, known);
    expect(p.fatal).toBeUndefined();
    expect(p.counts.rooms).toBe(3);
    expect(p.counts.furniture).toBe(1);
    expect(p.problems.map((x) => x.where)).toEqual(expect.arrayContaining(['../../evil.json', '家具「舊椅子」']));
    expect(p.problems.some((x) => x.level === 'error' && /房間/.test(x.where))).toBe(true);
  });

  it('is all-or-nothing: a failing write leaves the world untouched', async () => {
    const before = await readWorld();
    const broken: WorldSnapshot = { ...before, records: { ...before.records, rooms: [...before.records.rooms, { name: 'no id' }] } };
    await expect(restoreReplace(broken)).rejects.toBeInstanceOf(RestoreError);
    const after = await readWorld();
    expect(after.records).toEqual(before.records);
    expect(after.kv).toEqual(before.kv);
    expect(after.assets.length).toBe(before.assets.length);
  });
});
