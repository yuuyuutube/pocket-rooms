import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { readPack, type PackFile } from '../src/lab/packIO';
import { newBrief, packTemplate } from '../src/lab/brief';
import { zipStore, unzip, crc32 } from '../src/lab/zip';
import { exportPack } from '../src/lab/packStore';
import { installPack } from '../src/lab/packInstall';
import { contentHash, defaultChoices, itemAction, planPack, plannedBytes, roomNeeds, type PlanContext } from '../src/lab/packPlan';
import { FurnitureCatalog } from '../src/data/catalog';
import { db } from '../src/data/db';
import { putAssetDedup } from '../src/data/assets';
import { loadInstalledPacks } from '../src/data/packs';
import { createRoom, DEFAULT_FLOOR, DEFAULT_WALLPAPER } from '../src/model/room';
import { GAME_VERSION } from '../src/version';
import type { FurnitureDefinition, RoomData } from '../src/model/types';
import type { Blueprint } from '../src/model/blueprint';
import { captureBlueprint, placeBlueprint } from '../src/engine/blueprint';
import { addInstances } from '../src/model/room';
import { snowviewRoom } from '../src/content/rooms/snowview';
import { sheepNewYearRoom } from '../src/content/rooms/sheepNewYear';
import { christmasRoom } from '../src/content/rooms/seed';
import { floorList, wallList } from '../src/art/materials';
import { resolveRoom } from '../src/engine/resolve';
import { roomShape, validatePlacement } from '../src/engine/placement';

const te = new TextEncoder();
const json = (path: string, v: unknown): PackFile => ({ path, data: te.encode(JSON.stringify(v)) });

/** Bytes that pass header sniffing as a w x h PNG; `seed` makes the content (and its id) distinct. */
function png(w: number, h: number, seed = 0): Uint8Array {
  const b = new Uint8Array(41);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  b[40] = seed;
  return b;
}

const baseDef = () => {
  const b = { ...newBrief(), name: '展示架', slug: 'shelf', series: 'Little Workshop', footprint: { w: 1, d: 0.5 }, height: 1.5, rotations: [0, 1] as const };
  return JSON.parse(JSON.stringify(packTemplate({ ...b, rotations: [0, 1] }, 1).furniture[0])) as Record<string, any>;
};

interface ItemSpec { id: string; name?: string; height?: number; seed?: number }

/** A FURNITURE PACK as an agent would deliver it: manifest, furniture.json, images, rooms. */
function sourcePack(version: string, specs: ItemSpec[], opts: { rooms?: RoomData[]; manifest?: Record<string, unknown> } = {}): PackFile[] {
  const files: PackFile[] = [];
  const furniture = specs.map((s, i) => {
    const d = baseDef();
    d.id = s.id;
    d.name = s.name ?? s.id;
    d.collectionId = 'test-series';
    if (s.height) d.height = s.height;
    for (const r of ['0', '1']) {
      d.art.views[r].file = `images/${s.id}-r${r}.png`;
      files.push({ path: `images/${s.id}-r${r}.png`, data: png(600, 436, (s.seed ?? i) * 2 + Number(r)) });
    }
    return d;
  });
  const rooms = opts.rooms ?? [];
  rooms.forEach((r, i) => files.push(json(`rooms/r${i}.json`, { kind: 'pocket-rooms/room', schemaVersion: r.schemaVersion, room: r })));
  return [
    json('manifest.json', {
      kind: 'pocket-rooms/pack', schemaVersion: 1, id: 'test.pack', version, name: '測試家具包', creator: 'Agent A', releasedAt: '2026-12-01',
      gameVersion: '0.4.0', collection: { id: 'test-series', name: '測試系列', subtitle: 'VOL.01', color: '#88aacc' },
      furniture: specs.map((s) => ({ id: s.id, version: 1 })), ...(rooms[0] ? { demoRoom: rooms[0].id } : {}), ...opts.manifest,
    }),
    json('furniture.json', { kind: 'pocket-rooms/furniture', formatVersion: 1, collections: [], furniture }),
    ...files,
  ];
}

function roomWith(ids: string[], name = '示範房間'): RoomData {
  const r = createRoom(name, 8, 8);
  r.furnitureInstances = ids.map((f, i) => ({ instanceId: `i${i}`, furnitureId: f, rotation: 0, position: { x: i * 2, y: 0, z: 0 } }));
  return r;
}

/** Same rule as the import UI: every floor and wallpaper the game ships. */
const BUILT_IN_MATERIALS = new Set([DEFAULT_FLOOR, DEFAULT_WALLPAPER, ...[...floorList(), ...wallList()].filter((m) => !('custom' in m)).map((m) => m.id)]);

/** A test world: catalog + rooms in memory, everything else in (fake) IndexedDB. */
async function world() {
  const catalog = new FurnitureCatalog();
  await catalog.loadCustom();
  const rooms = new Map<string, RoomData>();
  const blueprints = new Map<string, Blueprint>();
  const ctx = async (): Promise<PlanContext> => {
    const assets = new Set((await (await db()).getAllKeys('assets')).map(String));
    return {
      installed: await loadInstalledPacks(),
      furniture: (id) => catalog.get(id), isBuiltIn: (id) => catalog.isBuiltIn(id),
      material: (id) => catalog.material(id), builtInMaterial: (id) => BUILT_IN_MATERIALS.has(id),
      hasAsset: (id) => assets.has(id),
      usage: (id) => [...rooms.values()].filter((r) => r.furnitureInstances.some((i) => i.furnitureId === id)).length,
      roomExists: (id) => rooms.has(id), blueprintExists: (id) => blueprints.has(id), gameVersion: GAME_VERSION,
    };
  };
  const install = async (files: PackFile[], tweak?: (c: ReturnType<typeof defaultChoices>) => void) => {
    const report = await readPack(files, { builtIn: (id) => catalog.isBuiltIn(id), custom: (id) => !!catalog.get(id) && !catalog.isBuiltIn(id) });
    const plan = await planPack(report, await ctx());
    const choices = defaultChoices(plan);
    tweak?.(choices);
    const res = await installPack(report, plan, choices, {
      catalog, plan: await ctx(), publishMaterial: async () => { throw new Error('no materials in this test'); },
      storeImage: (f) => putAssetDedup(new Blob([f.data as BlobPart], { type: 'image/png' })),
      roomExists: async (id) => rooms.has(id), putRoom: async (r) => { rooms.set(r.id, r); },
      putBlueprint: async (b) => { blueprints.set(b.id, b); },
    });
    return { report, plan, res };
  };
  const customCount = () => catalog.all().filter((d) => !catalog.isBuiltIn(d.id)).length;
  return { catalog, rooms, blueprints, ctx, install, customCount };
}

async function clearWorld() {
  const d = await db();
  for (const s of ['furniture', 'collections', 'kv', 'assets', 'materials'] as const) await d.clear(s);
}

beforeEach(clearWorld);

describe('pack files: manifest, rooms and untrusted content', () => {
  it('reads the manifest (pack id, version, series, furniture versions) and demo rooms', async () => {
    const room = roomWith(['test.a']);
    const r = await readPack(sourcePack('1.2.0', [{ id: 'test.a' }], { rooms: [room] }), { builtIn: () => false, custom: () => false });
    expect(r.fileErrors).toEqual([]);
    expect(r.manifest).toMatchObject({ id: 'test.pack', version: '1.2.0', name: '測試家具包', creator: 'Agent A', gameVersion: '0.4.0', furniture: [{ id: 'test.a', version: 1 }], demoRoom: room.id });
    expect(r.collections[0]).toMatchObject({ id: 'test-series', name: '測試系列', subtitle: 'VOL.01', version: '1.2.0', creator: 'Agent A', builtIn: false });
    expect(r.rooms[0]).toMatchObject({ id: room.id, furniture: ['test.a'] });
    expect(r.imageIds.size).toBe(2);
  });

  it('refuses newer pack formats, external resources and never touches scripts', async () => {
    const files = sourcePack('1.0.0', [{ id: 'test.a' }]);
    const evil = baseDef();
    evil.id = 'test.evil';
    evil.art.views['0'].file = 'https://example.com/x.png';
    evil.art.views['1'].file = 'javascript:alert(1)';
    files[1] = json('furniture.json', { kind: 'pocket-rooms/furniture', formatVersion: 1, furniture: [JSON.parse(new TextDecoder().decode(files[1].data)).furniture[0], evil] });
    files.push({ path: 'hack.js', data: te.encode('alert(1)') }, { path: 'index.html', data: te.encode('<script>') }, json('rooms/bad.json', { kind: 'pocket-rooms/room', room: { id: '../x' } }));
    const r = await readPack(files, { builtIn: () => false, custom: () => false });
    expect(r.items[1].value).toBeUndefined();
    expect(r.items[1].issues.filter((i) => /外部資源/.test(i.message))).toHaveLength(2);
    expect(r.ignored).toEqual(['hack.js', 'index.html']);
    expect(r.rooms[0].error).toBeTruthy();
    const newer = await readPack([json('manifest.json', { kind: 'pocket-rooms/pack', schemaVersion: 9, id: 'x', name: 'x', version: '1' })], { builtIn: () => false, custom: () => false });
    expect(newer.fileErrors[0].message).toMatch(/不支援的家具包格式 9/);
    expect(newer.manifest).toBeUndefined();
  });

  it('stops zip bombs: a size that lies and an impossible compression ratio', async () => {
    const big = new Uint8Array(3 * 1024 * 1024);
    for (let i = 0, x = 7; i < big.length; i++) { x = (x * 1103515245 + 12345) >>> 0; big[i] = (x >>> 24) & 15; }
    const deflated = new Uint8Array(await new Response(new Blob([big]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    const forge = (claimed: number) => {
      const zip = zipStore([{ path: 'a.bin', data: deflated }]);
      const v = new DataView(zip.buffer);
      const cd = v.getUint32(zip.length - 22 + 16, true);
      v.setUint16(8, 8, true); v.setUint16(cd + 10, 8, true); // method: deflate
      v.setUint32(22, claimed, true); v.setUint32(cd + 24, claimed, true); // uncompressed size
      v.setUint32(14, crc32(big), true); v.setUint32(cd + 16, crc32(big), true);
      return zip;
    };
    await expect(unzip(forge(big.length))).resolves.toHaveLength(1);
    await expect(unzip(forge(1000))).rejects.toThrow(/比標示的大小還大/);
    await expect(unzip(forge(150 * 1024 * 1024))).rejects.toThrow(/壓縮比異常/);
  });
});

describe('pack install, re-import and export', () => {
  it('installs into an empty world; importing the same pack again duplicates nothing', async () => {
    const w = await world();
    const room = roomWith(['test.a', 'test.b', 'mfr-coffee-cup']);
    const files = sourcePack('1.0.0', [{ id: 'test.a', name: '甲' }, { id: 'test.b', name: '乙' }], { rooms: [room] });
    const first = await w.install(files);
    expect(first.plan.state).toBe('new');
    expect(first.plan.items.map((i) => i.status)).toEqual(['new', 'new']);
    expect(plannedBytes(first.plan, defaultChoices(first.plan))).toBeGreaterThan(4 * 41);
    expect(first.res).toMatchObject({ created: 2, failed: [] });
    expect(first.res.rooms).toHaveLength(1);
    const placed = first.res.rooms[0];
    expect(placed.origin).toMatchObject({ kind: 'pack', from: 'test.pack', name: '測試家具包' });
    expect(placed.furnitureInstances.map((i) => i.furnitureId)).toEqual(['test.a', 'test.b', 'mfr-coffee-cup']);
    const series = w.catalog.collection('test-series')!;
    expect(series).toMatchObject({ name: '測試系列', version: '1.0.0', items: ['test.a', 'test.b'], demoRoom: placed.id });
    expect(w.catalog.seriesItems('test-series').map((d) => d.id)).toEqual(['test.a', 'test.b']);
    expect((await loadInstalledPacks())['test.pack']).toMatchObject({ version: '1.0.0', collectionId: 'test-series', rooms: { [room.id]: placed.id } });

    const again = await w.install(files);
    expect(again.plan.state).toBe('same');
    expect(again.plan.items.map((i) => i.status)).toEqual(['same', 'same']);
    expect(again.plan.rooms[0].installed).toBe(placed.id);
    expect(again.res).toMatchObject({ created: 0, updated: 0, copies: 0, rooms: [] });
    expect(w.customCount()).toBe(2);
    expect(w.rooms.size).toBe(1);
  });

  it('exported pack (series, demo room, cover, manifest) rebuilds everything in a clean world', async () => {
    const w = await world();
    const room = roomWith(['test.a', 'test.b']);
    await w.install(sourcePack('1.0.0', [{ id: 'test.a', name: '甲' }, { id: 'test.b', name: '乙' }], { rooms: [room] }));
    const series = w.catalog.collection('test-series')!;
    const cover = await putAssetDedup(new Blob([png(800, 600, 99) as BlobPart], { type: 'image/png' }));
    await w.catalog.saveCollection({ ...series, cover });
    const localRoom = [...w.rooms.values()][0];
    const before = await Promise.all(w.catalog.seriesItems('test-series').map((d) => contentHash(d)));
    const { zip, manifest } = await exportPack({
      packId: 'test.pack', version: '1.0.1', name: '測試家具包', collection: w.catalog.collection('test-series'),
      furniture: w.catalog.seriesItems('test-series'), materials: [], rooms: [localRoom], installed: (await loadInstalledPacks())['test.pack'],
    }, w.catalog);
    expect(manifest).toMatchObject({ kind: 'pocket-rooms/pack', id: 'test.pack', version: '1.0.1', gameVersion: GAME_VERSION, cover: 'preview/cover.png', demoRoom: localRoom.id });
    const names = (await unzip(zip)).map((e) => e.path);
    expect(names.slice(0, 3)).toEqual(['manifest.json', 'furniture.json', 'rooms/room.json']);
    expect(names).toContain('preview/cover.png');

    await clearWorld();
    const clean = await world();
    const res = await clean.install([{ path: 'pack.zip', data: zip }]);
    expect(res.plan.items.map((i) => i.status)).toEqual(['new', 'new']);
    expect(res.res.failed).toEqual([]);
    expect(await Promise.all(clean.catalog.seriesItems('test-series').map((d) => contentHash(d)))).toEqual(before);
    const rebuilt = [...clean.rooms.values()][0];
    expect(rebuilt.furnitureInstances.every((i) => !!clean.catalog.get(i.furnitureId))).toBe(true);
    expect(clean.catalog.collection('test-series')).toMatchObject({ name: '測試系列', demoRoom: rebuilt.id, cover });
  });

  it('update: new, modified, unchanged, removed and structural changes; placed furniture never disappears', async () => {
    const w = await world();
    const v1 = [{ id: 'test.a' }, { id: 'test.b', name: '乙' }, { id: 'test.c' }, { id: 'test.e' }];
    await w.install(sourcePack('1.0.0', v1));
    const mine = roomWith(['test.b', 'test.c', 'test.e'], '我的房間');
    w.rooms.set(mine.id, mine);
    const v11 = [{ id: 'test.a', seed: 0 }, { id: 'test.b', name: '乙（新版）', seed: 1 }, { id: 'test.c', height: 1.2, seed: 2 }, { id: 'test.d', seed: 4 }];
    const files = sourcePack('1.1.0', v11);
    const report = await readPack(files, { builtIn: () => false, custom: () => true });
    const plan = await planPack(report, await w.ctx());
    expect(plan.state).toBe('upgrade');
    expect(plan.items.map((i) => [i.packId, i.status])).toEqual([['test.a', 'same'], ['test.b', 'changed'], ['test.c', 'changed'], ['test.d', 'new']]);
    expect(plan.items[1].structural).toEqual([]);
    expect(plan.items[2].structural.map((s) => s.key)).toEqual(['height']);
    expect(plan.items[2].usedIn).toBe(1);
    expect(plan.removed.map((r) => r.packId)).toEqual(['test.e']);
    const c = defaultChoices(plan);
    expect(plan.items.map((p) => itemAction(p, c.items.has(p.index), 'update').kind)).toEqual(['skip', 'overwrite', 'version', 'create']);
    expect(plan.items.map((p) => itemAction(p, c.items.has(p.index), 'copy').kind)).toEqual(['skip', 'copy', 'copy', 'create']);
    expect(plan.items.map((p) => itemAction(p, c.items.has(p.index), 'skip').kind)).toEqual(['skip', 'skip', 'skip', 'create']);

    const { res } = await w.install(files);
    expect(res).toMatchObject({ created: 1, updated: 1, versions: 1, skipped: 1, failed: [] });
    expect(w.catalog.get('test.b')!.name).toBe('乙（新版）');
    // the room still uses the old C (archived, still resolvable); the series shows the new version
    expect(w.catalog.get('test.c')).toMatchObject({ height: 1.5, archived: true });
    const newC = (await loadInstalledPacks())['test.pack'].furniture['test.c'].local;
    expect(newC).not.toBe('test.c');
    expect(w.catalog.get(newC)!.height).toBe(1.2);
    expect(w.catalog.seriesItems('test-series').map((d) => d.id)).toEqual(['test.a', 'test.b', newC, 'test.e', 'test.d']);
    expect(w.catalog.get('test.e')).toBeDefined();
    expect(w.rooms.get(mine.id)!.furnitureInstances.map((i) => i.furnitureId)).toEqual(['test.b', 'test.c', 'test.e']);
    expect(w.catalog.collection('test-series')!.version).toBe('1.1.0');
  });

  it('a pack update never overwrites what the player edited; built-in ids become new furniture', async () => {
    const w = await world();
    await w.install(sourcePack('1.0.0', [{ id: 'test.a' }]));
    await w.catalog.publish({ ...w.catalog.get('test.a')!, name: '我改過的名字' });
    // the pack did not change A: the player's edit stays and nothing is offered
    const same = await w.install(sourcePack('1.0.1', [{ id: 'test.a' }]));
    expect(same.plan.items[0].status).toBe('same');
    expect(w.catalog.get('test.a')!.name).toBe('我改過的名字');
    // the pack changed A too: saved as a new furniture next to the player's
    const both = await w.install(sourcePack('1.1.0', [{ id: 'test.a', name: '官方新名字' }]));
    expect(both.plan.items[0]).toMatchObject({ status: 'changed', edited: true });
    expect(both.res.copies).toBe(1);
    expect(w.catalog.get('test.a')!.name).toBe('我改過的名字');

    const cup = w.catalog.get('mfr-coffee-cup')!;
    const clash = await w.install(sourcePack('1.0.0', [{ id: 'mfr-coffee-cup', name: '假杯子' }], { manifest: { id: 'other.pack' } }));
    expect(clash.plan.items[0].status).toBe('conflict');
    expect(clash.res.copies).toBe(1);
    expect(w.catalog.get('mfr-coffee-cup')).toBe(cup);
  });

  it('rooms need their furniture: missing selections are flagged, unknown furniture blocks the room', async () => {
    const w = await world();
    const ok = roomWith(['test.a', 'test.b']);
    const broken = roomWith(['test.a', 'nobody.chair'], '缺家具的房間');
    const files = sourcePack('1.0.0', [{ id: 'test.a' }, { id: 'test.b' }], { rooms: [ok, broken] });
    const report = await readPack(files, { builtIn: () => false, custom: () => false });
    const ctx = await w.ctx();
    const plan = await planPack(report, ctx);
    const c = defaultChoices(plan);
    c.items.delete(1);
    expect(roomNeeds(report, plan, c, ctx, 0)).toEqual({ pick: [1], missing: [] });
    expect(roomNeeds(report, plan, c, ctx, 1)).toEqual({ pick: [], missing: ['nobody.chair'] });
    const res = await installPack(report, plan, c, {
      catalog: w.catalog, plan: ctx, publishMaterial: async () => {},
      storeImage: (f) => putAssetDedup(new Blob([f.data as BlobPart], { type: 'image/png' })),
      roomExists: async () => false, putRoom: async (r) => { w.rooms.set(r.id, r); },
    });
    expect(res.rooms).toEqual([]);
    expect(res.failed.map((f) => f.name)).toEqual(['示範房間', '缺家具的房間']);
  });

  it('reports missing dependencies and packs made for a newer game', async () => {
    const w = await world();
    const files = sourcePack('1.0.0', [{ id: 'test.a' }], { manifest: { gameVersion: '9.0.0', dependencies: [{ id: 'other.pack', name: '別的包', version: '2.0' }] } });
    const plan = await planPack(await readPack(files, { builtIn: () => false, custom: () => false }), await w.ctx());
    expect(plan.gameTooOld).toBe(true);
    expect(plan.missingDeps).toEqual([{ id: 'other.pack', name: '別的包', version: '2.0' }]);
  });
});

describe('blueprints in packs (STAGE 4.4)', () => {
  it('exports a blueprint with its custom furniture and cover, installs it into an empty world with fresh ids', async () => {
    const w = await world();
    await w.install(sourcePack('1.0.0', [{ id: 'test.a' }]));
    const room = addInstances(createRoom('r', 8, 8), [
      { instanceId: 'x', furnitureId: 'test.a', rotation: 0, position: { x: 1, y: 1, z: 0 } },
      { instanceId: 'y', furnitureId: 'blk-cube', rotation: 0, position: { x: 3, y: 1, z: 1 }, variant: 'mint' },
    ]);
    const cap = captureBlueprint(room, w.catalog, ['x', 'y'], { name: '我的藍圖', category: 'sky', tags: ['測試'] });
    if (!cap.ok) throw new Error(cap.reason);
    const cover = await putAssetDedup(new Blob([png(64, 48, 9) as BlobPart], { type: 'image/png' }));
    const bp: Blueprint = { ...cap.blueprint, cover, favorite: true };
    const { zip, manifest, dependencies } = await exportPack({ packId: 'bp.test', version: '1.0.0', name: '我的藍圖', furniture: [], materials: [], rooms: [], blueprints: [bp] }, w.catalog);
    expect(dependencies.furniture).toBe(1);
    expect(manifest.blueprints).toEqual([{ id: bp.id, name: '我的藍圖', file: 'blueprints/blueprint.json' }].map((x) => ({ ...x, file: expect.stringMatching(/^blueprints\/.+\.json$/) })));
    const names = (await unzip(zip)).map((e) => e.path);
    expect(names.filter((n) => n.startsWith('blueprints/'))).toHaveLength(2);

    await clearWorld();
    const clean = await world();
    const first = await clean.install([{ path: 'bp.zip', data: zip }]);
    expect(first.report.blueprints).toHaveLength(1);
    expect(first.report.blueprints[0].cover).toBeTruthy();
    expect(first.res.failed).toEqual([]);
    expect(first.res.blueprints).toHaveLength(1);
    const got = first.res.blueprints[0];
    expect(got.id).not.toBe(bp.id);
    expect(got).toMatchObject({ name: '我的藍圖', category: 'sky', tags: ['測試'], source: { kind: 'pack', packId: 'bp.test', key: bp.id } });
    expect(got.favorite).toBeUndefined();
    expect(got.cover).toBe(cover);
    expect(got.items.map((i) => i.furnitureId).sort()).toEqual(['blk-cube', 'test.a']);
    expect(got.dependencies.find((d) => d.furnitureId === 'test.a')?.rev).toBe(clean.catalog.get('test.a')!.updatedAt);
    // placeable exactly as saved
    const placed = placeBlueprint(got, clean.catalog, createRoom('e', 8, 8), { x: 2, y: 2, z: 0 });
    expect(placed.problems).toEqual([]);
    expect(placed.notes).toEqual([]);
    // importing the same pack again: the blueprint is recognised and not added twice by default
    const again = await clean.install([{ path: 'bp.zip', data: zip }]);
    expect(again.plan.blueprints[0].installed).toBe(got.id);
    expect(again.res.blueprints).toEqual([]);
    expect(clean.blueprints.size).toBe(1);
  });

  it('a blueprint whose furniture is neither in the pack nor in the world is not imported', async () => {
    const w = await world();
    const files = sourcePack('1.0.0', [{ id: 'test.a' }]);
    files.push(json('blueprints/b.json', { kind: 'pocket-rooms/blueprint', blueprint: {
      id: 'bp1', schemaVersion: 1, name: '缺家具', category: 'art', tags: [], createdAt: 1, updatedAt: 1, version: 1, origin: { kind: 'min' }, anchor: { x: 0, y: 0, z: 0 },
      bounds: { w: 1, d: 1, h: 1 }, items: [{ key: 'k1', furnitureId: 'nobody.chair', rotation: 0, position: { x: 0, y: 0, z: 0 } }], dependencies: [], rotations: [0],
    } }), json('blueprints/bad.json', { kind: 'pocket-rooms/blueprint', blueprint: { id: 'bp2', schemaVersion: 9, items: [] } }));
    const { report, res } = await w.install(files);
    expect(report.blueprints.map((b) => [b.id, !!b.value, b.error ?? ''])).toEqual([['bp1', true, ''], ['bp2', false, '藍圖格式比這個版本新，請更新網站']]);
    expect(res.blueprints).toEqual([]);
    expect(res.failed.map((f) => f.name)).toEqual(['缺家具']);
  });
});

describe('content hash', () => {
  it('ignores ids, timestamps, series and archive flags but not content', async () => {
    const d = baseDef() as unknown as FurnitureDefinition;
    const h = await contentHash(d);
    expect(await contentHash({ ...d, id: 'x', createdAt: 1, updatedAt: 2, collectionId: 'y', archived: true })).toBe(h);
    expect(await contentHash({ ...d, name: 'other' })).not.toBe(h);
  });
});

describe('older pack versions', () => {
  it('never pre-selects a downgrade', async () => {
    const w = await world();
    await w.install(sourcePack('1.1.0', [{ id: 'test.a', name: '新名字' }]));
    const plan = await planPack(await readPack(sourcePack('1.0.0', [{ id: 'test.a', name: '舊名字' }, { id: 'test.z' }]), { builtIn: () => false, custom: () => true }), await w.ctx());
    expect(plan.state).toBe('older');
    expect([...defaultChoices(plan).items]).toEqual([1]);
  });
});

describe('real furniture series through a pack (STAGE 4.7 §15)', () => {
  /** Layout without ids: what the player sees must be identical after the trip. */
  const layout = (r: RoomData) => {
    const byId = new Map(r.furnitureInstances.map((i) => [i.instanceId, i]));
    return r.furnitureInstances.map((i) => [i.furnitureId, i.rotation, i.position.x, i.position.y, i.position.z, i.variant ?? '', i.parentInstanceId ? byId.get(i.parentInstanceId)?.furnitureId : '', i.surfaceId ?? ''].join('|')).sort();
  };
  const illegal = (r: RoomData, catalog: FurnitureCatalog) => {
    const resolved = resolveRoom(r, catalog);
    return [...resolved.values()].filter((x) => !validatePlacement(roomShape(r), resolved, x, new Set([x.inst.instanceId])).ok).map((x) => x.def.id);
  };

  it('Snowview Inn, Sheep New Year and Christmas rooms and a Snowview blueprint rebuild in a clean world', async () => {
    const w = await world();
    const rooms = [snowviewRoom(), sheepNewYearRoom(), christmasRoom()];
    for (const r of rooms) expect(illegal(r, w.catalog)).toEqual([]);
    // a blueprint of the Snowview tea corner: a carrier with what stands on it
    const snow = rooms[0];
    const parent = snow.furnitureInstances.find((i) => snow.furnitureInstances.some((c) => c.parentInstanceId === i.instanceId))!;
    const ids = [parent.instanceId, ...snow.furnitureInstances.filter((c) => c.parentInstanceId === parent.instanceId).map((c) => c.instanceId)];
    expect(ids.length).toBeGreaterThan(1);
    const cap = captureBlueprint(snow, w.catalog, ids, { name: '雪見茶席', category: 'furniture-set', tags: [] });
    if (!cap.ok) throw new Error(cap.reason);

    const { zip, dependencies } = await exportPack({ packId: 'check.series', version: '1.0.0', name: '季節系列', furniture: [], materials: [], rooms, blueprints: [cap.blueprint] }, w.catalog);
    expect(dependencies.furniture).toBe(0); // built-in series travel by reference, never as copies

    await clearWorld();
    const clean = await world();
    const before = clean.customCount();
    const { res } = await clean.install([{ path: 'series.zip', data: zip }]);
    expect(res.failed).toEqual([]);
    expect(clean.customCount()).toBe(before);
    const rebuilt = [...clean.rooms.values()];
    expect(rebuilt).toHaveLength(3);
    for (const src of rooms) {
      const got = rebuilt.find((r) => r.name === src.name)!;
      expect(layout(got)).toEqual(layout(src));
      expect(got.environmentSettings).toEqual(src.environmentSettings);
      expect(illegal(got, clean.catalog)).toEqual([]);
    }
    const bp = res.blueprints[0];
    const placed = placeBlueprint(bp, clean.catalog, createRoom('e', 8, 8), { x: 2, y: 2, z: 0 });
    expect(placed.problems).toEqual([]);
    expect(placed.ok).toBe(true);
    expect(placed.ids).toHaveLength(ids.length);
    expect(placed.room.furnitureInstances.filter((i) => i.parentInstanceId)).toHaveLength(ids.length - 1);
  });
});

