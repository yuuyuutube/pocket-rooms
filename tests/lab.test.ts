import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { checkFurnitureDefinition, checkCustomMaterial } from '../src/model/furnitureSchema';
import { FURNITURE_SCHEMA_VERSION } from '../src/model/types';
import { FurnitureCatalog } from '../src/data/catalog';
import { contentId, putAssetDedup, allAssetIds } from '../src/data/assets';
import { draftsRepo } from '../src/data/repo';
import { referenceImage } from '../src/lab/reference';
import { sanitizeRoom } from '../src/model/validate';
import { createRoom } from '../src/model/room';

const view = { assetId: 'img-a', anchor: { x: 50, y: 80 }, scale: 0.5 };
const chair = () => ({
  id: 'user.chair', schemaVersion: 2, name: '椅子', category: 'table', collectionId: 'user',
  art: { kind: 'image', views: { 0: view, 1: { mirrorOf: 0, anchor: { x: 50, y: 80 }, scale: 0.5 } } },
  footprint: { w: 1, d: 1 }, height: 1, placementType: 'floor', availableRotations: [0, 1],
  surfaces: [{ id: 'seat', rect: { x0: 0.1, y0: 0.1, x1: 0.9, y1: 0.9 }, z: 0.5, accepts: ['small'] }],
  variants: [],
});

describe('furniture definition validation', () => {
  it('accepts a complete image definition and keeps explicit values', () => {
    const { value, issues } = checkFurnitureDefinition(chair());
    expect(issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(value!.availableRotations).toEqual([0, 1]);
    expect(value!.surfaces[0].z).toBe(0.5);
    expect(value!.collisionType).toBe('solid');
  });

  it('never fakes rotations that have no drawing', () => {
    const raw = { ...chair(), availableRotations: [0, 1, 2, 3] };
    const { value, issues } = checkFurnitureDefinition(raw);
    expect(value).toBeUndefined();
    expect(issues.find((i) => i.path === 'availableRotations[2]')?.message).toMatch(/沒有圖片/);
  });

  it('derives rotations from the drawings when omitted, with a warning', () => {
    const raw: Record<string, unknown> = chair();
    delete raw.availableRotations;
    const { value, issues } = checkFurnitureDefinition(raw);
    expect(value!.availableRotations).toEqual([0, 1]);
    expect(issues.some((i) => i.path === 'availableRotations' && i.level === 'warn')).toBe(true);
  });

  it('points at the exact field of every error', () => {
    const raw = { ...chair(), footprint: { w: 1.3, d: 0 }, surfaces: [{ id: 'top', rect: { x0: 0, y0: 0, x1: 2, y1: 1 }, z: 3, accepts: [] }] };
    const paths = checkFurnitureDefinition(raw).issues.filter((i) => i.level === 'error').map((i) => i.path);
    expect(paths).toContain('footprint.w');
    expect(paths).toContain('footprint.d');
    expect(paths).toContain('surfaces[0].z');
  });

  it('rejects newer schema versions explicitly', () => {
    const { issues } = checkFurnitureDefinition({ ...chair(), schemaVersion: FURNITURE_SCHEMA_VERSION + 1 });
    expect(issues.find((i) => i.path === 'schemaVersion')?.message).toMatch(/不支援/);
  });

  it('reports missing assets when an asset check is given', () => {
    const { issues } = checkFurnitureDefinition(chair(), { assets: () => false });
    expect(issues.some((i) => i.path === 'art.views.0.assetId')).toBe(true);
  });

  it('refuses non-builtin procedural models and mirrors of mirrors', () => {
    expect(checkFurnitureDefinition({ ...chair(), art: { kind: 'procedural', model: 'evil' } }).value).toBeUndefined();
    const raw = chair();
    (raw.art.views as Record<number, unknown>)[2] = { mirrorOf: 1, anchor: { x: 0, y: 0 }, scale: 1 };
    expect(checkFurnitureDefinition({ ...raw, availableRotations: [0, 1, 2] }).value).toBeUndefined();
  });

  it('keeps functional furniture as inert data and refuses code-like params', () => {
    const ok = checkFurnitureDefinition({
      ...chair(), abilities: ['decorative', 'functional'],
      functions: [{ functionId: 'room.bgm', params: { track: 'rain', volume: 0.5 }, trigger: 'tap', scope: 'room', onRemove: 'stop' }],
      limits: { placement: [{ scope: 'room', max: 1 }], activation: [{ scope: 'functionType', max: 1, functionId: 'room.bgm' }] },
    });
    expect(ok.value!.functions![0].params).toEqual({ track: 'rain', volume: 0.5 });
    expect(ok.value!.limits!.activation![0].functionId).toBe('room.bgm');
    const bad = checkFurnitureDefinition({ ...chair(), functions: [{ functionId: 'room.bgm', params: { run: { code: 'alert(1)' } } }] });
    expect(bad.issues.some((i) => i.path === 'functions[0].params.run')).toBe(true);
    expect(checkFurnitureDefinition({ ...chair(), functions: [{ functionId: 'Bad Id()' }] }).value).toBeUndefined();
  });

  it('cleans float noise on contact faces', () => {
    const raw = { ...chair(), height: 0.1 + 0.2, surfaces: [] };
    expect(checkFurnitureDefinition(raw).value!.height).toBe(0.3);
  });

  it('validates custom materials', () => {
    expect(checkCustomMaterial({ id: 'm1', kind: 'floor', name: '磁磚', assetId: 'img-x', repeat: 1 }).value!.mode).toBe('flat');
    expect(checkCustomMaterial({ id: 'm1', kind: 'floor', name: '磁磚', assetId: 'img-x', repeat: 20 }).value).toBeUndefined();
  });
});

describe('lab storage', () => {
  it('stores identical images once (content addressed)', async () => {
    const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const a = await putAssetDedup(new Blob([bytes], { type: 'image/png' }));
    const b = await putAssetDedup(new Blob([bytes], { type: 'image/png' }));
    expect(a).toBe(b);
    expect(a).toBe(await contentId(new Blob([bytes], { type: 'image/png' })));
    expect((await allAssetIds()).filter((x) => x === a).length).toBe(1);
  });

  it('keeps drafts apart from published furniture', async () => {
    const def = checkFurnitureDefinition(chair()).value!;
    await draftsRepo.put({ id: 'draft-1', kind: 'furniture', data: def, savedAt: 1 });
    const cat = new FurnitureCatalog();
    await cat.loadCustom();
    expect(cat.get('user.chair')).toBeUndefined();
    expect((await draftsRepo.list())[0].id).toBe('draft-1');
  });

  it('publishes into the live catalog and archives without breaking resolution', async () => {
    const cat = new FurnitureCatalog();
    let changes = 0;
    cat.onChange(() => changes++);
    const def = checkFurnitureDefinition(chair()).value!;
    await cat.publish(def);
    expect(cat.list().some((d) => d.id === 'user.chair')).toBe(true);
    await cat.setArchived('user.chair', true);
    expect(cat.list().some((d) => d.id === 'user.chair')).toBe(false);
    expect(cat.get('user.chair')?.archived).toBe(true);
    expect(changes).toBe(2);
    // a fresh catalog (page reload) still finds it
    const again = new FurnitureCatalog();
    await again.loadCustom();
    expect(again.get('user.chair')?.name).toBe('椅子');
    await expect(cat.publish({ ...def, id: 'mfr-bed' })).rejects.toThrow();
  });
});

describe('reference images', () => {
  it('puts the anchor exactly on the footprint centre in output px', () => {
    const r = referenceImage({ footprint: { w: 2, d: 1 }, height: 1, placementType: 'floor' }, 0);
    const vb = /viewBox="(-?[\d.]+) (-?[\d.]+)/.exec(r.svg)!;
    expect(r.anchor.x).toBe(-Number(vb[1]) * 2);
    expect(r.anchor.y).toBe(-Number(vb[2]) * 2);
    expect(r.scale).toBe(0.5);
    expect(r.width).toBeGreaterThan(0);
  });
});

describe('rooms keep reserved function state', () => {
  it('round-trips functionState through sanitizeRoom', () => {
    const room = { ...createRoom('a', 4, 4), functionState: { bgm: { source: 'x' } } };
    expect(sanitizeRoom(JSON.parse(JSON.stringify(room))).functionState).toEqual({ bgm: { source: 'x' } });
  });
});
