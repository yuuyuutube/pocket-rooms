import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { FILE_PREFIX, expandFiles, formatReport, readPack, replaceAssets, summary, type PackFile } from '../src/lab/packIO';
import { newBrief, packTemplate } from '../src/lab/brief';
import { zipStore, unzip } from '../src/lab/zip';
import { exportItems } from '../src/lab/packStore';
import { FurnitureCatalog } from '../src/data/catalog';
import { putAssetDedup } from '../src/data/assets';
import { createRoom } from '../src/model/room';
import { migrateRoom, roomImpact, structuralChanges, impactProblems } from '../src/lab/editSafety';
import type { FurnitureDefinition, FurnitureInstance } from '../src/model/types';

/** Smallest bytes that pass header sniffing as a PNG of w x h. */
function png(w: number, h: number): Uint8Array {
  const b = new Uint8Array(40);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}
const te = new TextEncoder();
const json = (path: string, v: unknown): PackFile => ({ path, data: te.encode(JSON.stringify(v)) });
const known = { builtIn: (id: string) => id === 'mfr-coffee-cup', custom: (id: string) => id === 'mine.existing' };

const shelfPack = () => {
  const b = { ...newBrief(), name: '展示架', slug: 'shelf', series: 'Little Workshop', footprint: { w: 1, d: 0.5 }, height: 1.5, rotations: [0, 1] as const,
    surfaces: [{ name: '下層', z: 0.5 }, { name: '上層', z: 1.5 }] };
  return packTemplate({ ...b, rotations: [0, 1] }, 1);
};

describe('structured furniture import (pure)', () => {
  it('a brief template with its images imports cleanly, images become placeholders', async () => {
    const r = await readPack([json('pack/furniture.json', shelfPack()), { path: 'pack/images/shelf-r0.png', data: png(600, 436) },
      { path: 'pack/images/shelf-r1.png', data: png(600, 436) }], known);
    expect(r.fileErrors).toEqual([]);
    expect(summary(r)).toEqual({ ok: 1, failed: 0, review: 0, duplicates: 0 });
    const def = r.items[0].value as FurnitureDefinition;
    expect(def.art.kind === 'image' && def.art.views[0]?.assetId).toBe(`${FILE_PREFIX}images/shelf-r0.png`);
    expect(r.items[0].images.size).toBe(2);
    expect(r.collections[0]).toMatchObject({ id: 'little-workshop', builtIn: false });
    const real = replaceAssets(def, new Map([[`${FILE_PREFIX}images/shelf-r0.png`, 'asset_a'], [`${FILE_PREFIX}images/shelf-r1.png`, 'asset_b']]));
    expect(real.art.kind === 'image' && real.art.views[1]?.assetId).toBe('asset_b');
  });

  it('reports missing files, bad images and field errors with their paths, item by item', async () => {
    const pack = shelfPack();
    const bad = JSON.parse(JSON.stringify(pack.furniture[0]));
    bad.id = 'mine.bad';
    bad.footprint = { w: 0.3, d: 1 };
    const svg = JSON.parse(JSON.stringify(pack.furniture[0]));
    svg.id = 'mine.svg';
    svg.art.views['1'].file = 'images/evil.svg';
    pack.furniture.push(bad, svg);
    const r = await readPack([json('furniture.json', pack), { path: 'images/shelf-r0.png', data: png(600, 436) },
      { path: 'images/evil.svg', data: te.encode('<svg onload="alert(1)"/>') }, { path: 'images/extra.png', data: png(4, 4) }], known);
    const [first, second, third] = r.items;
    expect(first.value).toBeUndefined();
    expect(first.issues.find((i) => i.path === 'art.views.1.file')?.message).toMatch(/找不到圖片檔 images\/shelf-r1.png/);
    expect(second.issues.some((i) => i.path === 'footprint.w')).toBe(true);
    expect(third.issues.find((i) => i.path === 'art.views.1.file')?.message).toMatch(/SVG/);
    expect(r.unused).toEqual(['images/extra.png']);
    expect(formatReport(r)).toContain('art.views.1.file');
  });

  it('file level problems: bad JSON, unknown kind, newer format version', async () => {
    const r = await readPack([
      { path: 'a.json', data: te.encode('{ nope') },
      json('b.json', { kind: 'someone/else', formatVersion: 1 }),
      json('c.json', { kind: 'pocket-rooms/furniture', formatVersion: 99, furniture: [] }),
    ], known);
    expect(r.fileErrors.map((e) => e.path)).toEqual(['a.json', 'b.json', 'c.json']);
    expect(r.fileErrors[2].message).toMatch(/不支援的格式版本 99/);
  });

  it('duplicate ids: inside the batch is an error, built-in gets a new id, existing becomes a modification', async () => {
    const base = shelfPack().furniture[0] as Record<string, unknown>;
    const mk = (id: string) => ({ ...JSON.parse(JSON.stringify(base)), id });
    const pack = { kind: 'pocket-rooms/furniture', formatVersion: 1, furniture: [mk('a.one'), mk('a.one'), mk('mfr-coffee-cup'), mk('mine.existing')] };
    const r = await readPack([json('furniture.json', pack), { path: 'images/shelf-r0.png', data: png(600, 436) }, { path: 'images/shelf-r1.png', data: png(600, 436) }], known);
    expect(r.items.map((i) => i.duplicate)).toEqual([undefined, 'batch', 'builtin', 'custom']);
    expect(r.items[1].value).toBeUndefined();
    expect(r.items[2].value).toBeDefined();
  });

  it('accepts a ZIP with one top folder, and bare definition JSON files', async () => {
    const pack = shelfPack();
    const zip = zipStore([
      { path: 'my-pack/furniture.json', data: te.encode(JSON.stringify(pack)) },
      { path: 'my-pack/images/shelf-r0.png', data: png(600, 436) },
      { path: 'my-pack/images/shelf-r1.png', data: png(600, 436) },
    ]);
    const { files } = await expandFiles([{ path: 'my-pack.zip', data: zip }]);
    expect(files.map((f) => f.path)).toContain('images/shelf-r0.png');
    expect(summary(await readPack([{ path: 'my-pack.zip', data: zip }], known)).ok).toBe(1);
    const bare = await readPack([json('one.json', pack.furniture[0]), { path: 'shelf-r0.png', data: png(600, 436) }, { path: 'shelf-r1.png', data: png(600, 436) }], known);
    expect(summary(bare).ok).toBe(1); // found by file name
  });

  it('flags drawings far off the expected size for a person to check', async () => {
    const r = await readPack([json('furniture.json', shelfPack()), { path: 'images/shelf-r0.png', data: png(600, 2400) }, { path: 'images/shelf-r1.png', data: png(600, 436) }], known);
    expect(r.items[0].value).toBeDefined();
    expect(r.items[0].review.join()).toMatch(/比例|錨點/);
  });
});

describe('single item export round-trips', () => {
  it('exported ZIP reads back as the same definition with every image', async () => {
    const a = await putAssetDedup(new Blob([png(600, 436) as BlobPart], { type: 'image/png' }));
    const o = await putAssetDedup(new Blob([png(800, 600) as BlobPart], { type: 'image/png' }));
    const def = JSON.parse(JSON.stringify(shelfPack().furniture[0])) as FurnitureDefinition;
    def.id = 'mine.round';
    def.collectionId = 'user';
    const v = { assetId: a, anchor: { x: 300, y: 268 }, scale: 0.5, source: { original: o, w: 800, h: 600, crop: { x: 1, y: 2, w: 600, h: 436 } } };
    def.art = { kind: 'image', views: { 0: v, 1: { ...v } } };
    const cat = new FurnitureCatalog();
    const zip = await exportItems([def], cat);
    const names = (await unzip(zip)).map((e) => e.path);
    expect(names).toEqual(['furniture.json', 'images/mine-round-r0.png', 'originals/mine-round-r0.png']);
    const r = await readPack([{ path: 'x.zip', data: zip }], { builtIn: () => false, custom: () => false });
    expect(summary(r)).toMatchObject({ ok: 1, failed: 0 });
    const back = r.items[0].value as FurnitureDefinition;
    const map = new Map([[`${FILE_PREFIX}images/mine-round-r0.png`, a], [`${FILE_PREFIX}originals/mine-round-r0.png`, o]]);
    const restored = replaceAssets(back, map);
    expect(restored.art).toEqual(def.art);
    expect(restored.surfaces).toEqual(def.surfaces);
  });
});

describe('edit safety', () => {
  const table = (): FurnitureDefinition => ({
    id: 'mine.table', schemaVersion: 2, name: '桌', category: 'table', collectionId: 'user', tags: [],
    art: { kind: 'image', views: { 0: { assetId: 'x', anchor: { x: 1, y: 1 }, scale: 0.5 }, 1: { assetId: 'y', anchor: { x: 1, y: 1 }, scale: 0.5 } } },
    footprint: { w: 1, d: 1 }, height: 1, availableRotations: [0, 1], placementType: 'floor', collisionType: 'solid', stackTags: [],
    surfaces: [{ id: 'top', rect: { x0: 0, y0: 0, x1: 1, y1: 1 }, z: 1, accepts: ['small'] }],
    variants: [{ id: 'pink', swatch: '#f4a7b9', params: {} }, { id: 'mint', swatch: '#a8dcc3', params: {} }],
    animation: null, interactionPoints: [], createdAt: 0, updatedAt: 0,
  });
  const cup: FurnitureDefinition = { ...table(), id: 'mine.cup', footprint: { w: 0.25, d: 0.25 }, height: 0.3, surfaces: [], variants: [], stackTags: ['small'], placementModes: ['ground', 'surface'] };
  const catalog = (defs: FurnitureDefinition[]) => ({ get: (id: string) => defs.find((d) => d.id === id) });
  const inst = (id: string, f: string, x: number, y: number, extra: Partial<FurnitureInstance> = {}): FurnitureInstance =>
    ({ instanceId: id, furnitureId: f, rotation: 1, position: { x, y, z: 0 }, ...extra });

  it('low risk edits are not structural', () => {
    expect(structuralChanges(table(), { ...table(), name: '新名字', tags: ['a'], description: 'x' })).toEqual([]);
    expect(structuralChanges(table(), { ...table(), footprint: { w: 2, d: 1 } }).map((c) => c.key)).toEqual(['footprint']);
  });

  it('finds rooms the change would break and migrates them without deleting anything', () => {
    const room = createRoom('r', 4, 4);
    room.furnitureInstances = [
      inst('t1', 'mine.table', 0, 0, { variant: 'mint' }),
      inst('t2', 'mine.table', 1, 0),
      inst('c1', 'mine.cup', 0, 0, { parentInstanceId: 't1', surfaceId: 'top', localPosition: { x: 0.5, y: 0.5 }, rotation: 0 }),
    ];
    const old = table();
    const next: FurnitureDefinition = { ...table(), footprint: { w: 2, d: 1 }, availableRotations: [0],
      art: { kind: 'image', views: { 0: { assetId: 'x', anchor: { x: 1, y: 1 }, scale: 0.5 } } },
      variants: [{ id: 'pink', swatch: '#f4a7b9', params: {} }],
      surfaces: [{ id: 'board', rect: { x0: 0, y0: 0, x1: 2, y1: 1 }, z: 1, accepts: ['small'] }] };
    const imp = roomImpact(room, old, next, catalog([next, cup]))!;
    expect(imp).toMatchObject({ count: 2, rotationGone: 2, variantGone: 1, surfaceGone: 1 });
    expect(imp.invalid).toBeGreaterThan(0); // the two tables now overlap
    expect(impactProblems(imp)).toBeGreaterThan(0);
    const m = migrateRoom(room, next);
    expect(m.furnitureInstances).toHaveLength(3);
    expect(m.furnitureInstances[0].rotation).toBe(0);
    expect(m.furnitureInstances[0].variant).toBeUndefined();
    expect(m.furnitureInstances[2].surfaceId).toBe('board');
    expect(roomImpact(createRoom('empty'), old, next, catalog([next]))).toBeNull();
  });

  it('a harmless structural change reports no problems', () => {
    const room = createRoom('r', 6, 6);
    room.furnitureInstances = [inst('t1', 'mine.table', 0, 0)];
    const next = { ...table(), height: 1.25, surfaces: [{ id: 'top', rect: { x0: 0, y0: 0, x1: 1, y1: 1 }, z: 1.25, accepts: ['small'] }] };
    const imp = roomImpact(room, table(), next, catalog([next]))!;
    expect(impactProblems(imp)).toBe(0);
  });
});
