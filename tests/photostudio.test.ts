import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  autoCanvasAspect, checkSize, CUSTOM_EDGE, deviceLimits, fitFrame, insetFrame, outputSize, PHOTO_RATIOS, PHOTO_STYLES, ratioAspect, styleLayout, type Box,
} from '../src/render/photoLayout';
import { defaultPhotoSettings, sanitizePhoto, sanitizePhotoSettings } from '../src/model/photo';
import { db } from '../src/data/db';
import { getAsset } from '../src/data/assets';
import { photosRepo, PHOTO_MAX_BYTES } from '../src/data/photos';
import { buildBackup, parseBackup, readWorld, restoreReplace, type KnownContent } from '../src/data/backup';
import { unzip, zipStore } from '../src/lab/zip';
import { PNG_1PX } from './legacy/samples';

const close = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps * Math.max(1, Math.abs(b));
const inside = (b: Box, W: number, H: number) => b.x >= -1e-6 && b.y >= -1e-6 && b.x + b.w <= W + 1e-6 && b.y + b.h <= H + 1e-6 && b.w > 0 && b.h > 0;
const overlap = (a: Box, b: Box) => a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;

describe('photo layout (STAGE 4.5)', () => {
  it('canvas ratios are separate from the room; custom and auto follow their inputs', () => {
    const room = { w: 900, h: 600 };
    expect(ratioAspect('auto', room)).toBe(1.5);
    expect(ratioAspect('1:1', room)).toBe(1);
    expect(ratioAspect('16:9', room)).toBeCloseTo(16 / 9);
    expect(ratioAspect('9:16', room)).toBeCloseTo(9 / 16);
    expect(ratioAspect('4:5', room)).toBeCloseTo(0.8);
    expect(ratioAspect('postcard-l', room)).toBeCloseTo(1.48);
    expect(ratioAspect('a4-p', room)).toBeCloseTo(210 / 297);
    expect(ratioAspect('custom', room, { w: 3, h: 2 })).toBe(1.5);
    expect(ratioAspect('custom', room)).toBe(1);
    expect(PHOTO_RATIOS.map((r) => r.id)).toEqual(['auto', '1:1', '4:5', '16:9', '9:16', 'postcard-l', 'postcard-p', 'a4-l', 'a4-p', 'custom']);
  });

  it('output size keeps the long edge and the aspect', () => {
    expect(outputSize(3200, 16 / 9)).toEqual({ w: 3200, h: 1800 });
    expect(outputSize(3200, 9 / 16)).toEqual({ w: 1800, h: 3200 });
    expect(outputSize(1600, 1)).toEqual({ w: 1600, h: 1600 });
  });

  it('the camera frame contains the room with the photo aspect: never stretched', () => {
    const room = { x: -400, y: -120, w: 800, h: 520 };
    for (const aspect of [1, 16 / 9, 9 / 16, 0.8, 1.48, 3]) {
      const f = fitFrame(room, aspect, 10);
      expect(close(f.w / f.h, aspect)).toBe(true);
      expect(f.x).toBeLessThanOrEqual(room.x - 10 + 1e-6);
      expect(f.y).toBeLessThanOrEqual(room.y - 10 + 1e-6);
      expect(f.x + f.w).toBeGreaterThanOrEqual(room.x + room.w + 10 - 1e-6);
      expect(f.y + f.h).toBeGreaterThanOrEqual(room.y + room.h + 10 - 1e-6);
      // centred, and tight on one axis
      expect(close(f.x + f.w / 2, room.x + room.w / 2)).toBe(true);
      expect(close(f.w, room.w + 20) || close(f.h, room.h + 20)).toBe(true);
    }
    const s = insetFrame({ x: 10, y: 20, w: 800, h: 500 }, 1);
    expect(s).toEqual({ x: 160, y: 20, w: 500, h: 500 });
  });

  it('size guard: too large is refused with a lower size that works', () => {
    const desk = deviceLimits(16384, false);
    const phone = deviceLimits(8192, true);
    const low = deviceLimits(16384, false, 2);
    expect(phone.edge).toBe(4096);
    expect(low.area).toBeLessThan(desk.area);
    expect(deviceLimits(0, false).texture).toBe(4096);

    expect(checkSize({ w: 3200, h: 1800 }, { w: 3000, h: 1600 }, desk)).toEqual({ ok: true, maxEdge: 3200 });
    for (const lim of [desk, phone, low, deviceLimits(4096, false)]) {
      for (const [edge, aspect] of [[12000, 2], [12000, 1], [6400, 9 / 16], [9000, 1.48]] as const) {
        const size = outputSize(edge, aspect);
        const photo = { w: Math.round(size.w * 0.8), h: Math.round(size.h * 0.8) };
        const c = checkSize(size, photo, lim);
        if (c.ok) continue;
        expect(c.maxEdge).toBeLessThan(edge);
        expect(c.maxEdge).toBeGreaterThanOrEqual(CUSTOM_EDGE.min);
        const s2 = outputSize(c.maxEdge, aspect);
        const p2 = { w: Math.round(s2.w * 0.8), h: Math.round(s2.h * 0.8) };
        expect(checkSize(s2, p2, lim).ok).toBe(true);
      }
    }
    // the GPU texture limit counts the room part alone
    expect(checkSize({ w: 5000, h: 5000 }, { w: 4500, h: 4500 }, deviceLimits(4096, false)).ok).toBe(false);
  });

  it('every style places the picture, text and strip inside the canvas without overlap', () => {
    for (const style of PHOTO_STYLES) {
      for (const [W, H] of [[3200, 1800], [1800, 3200], [2000, 2000], [3200, 2262]]) {
        for (const hasText of [false, true]) {
          const L = styleLayout(style, W, H, { hasText, hasStrip: true });
          expect(inside(L.photo, W, H), `${style} ${W}x${H}`).toBe(true);
          if (L.text) {
            expect(inside(L.text, W, H)).toBe(true);
            expect(overlap(L.text, L.photo)).toBe(false);
          }
          if (L.strip) {
            expect(style).toBe('catalog');
            expect(inside(L.strip, W, H)).toBe(true);
            expect(overlap(L.strip, L.photo)).toBe(false);
          }
          if (!hasText && style !== 'card') expect(L.text).toBeUndefined();
        }
      }
    }
    // no text: plain and transparent are the room alone, edge to edge
    expect(styleLayout('plain', 1000, 800, { hasText: false }).photo).toEqual({ x: 0, y: 0, w: 1000, h: 800 });
    expect(styleLayout('transparent', 1000, 800, { hasText: true }).text).toBeUndefined();
  });

  it('auto canvas: the photo box keeps the room aspect in every style', () => {
    for (const style of PHOTO_STYLES) {
      for (const room of [0.6, 1, 1.6, 2.4]) {
        const opts = { hasText: true, hasStrip: true };
        const a = autoCanvasAspect(style, room, opts);
        const s = outputSize(4000, a);
        const L = styleLayout(style, s.w, s.h, opts);
        expect(Math.abs(L.photo.w / L.photo.h - room) / room, `${style} ${room}`).toBeLessThan(0.01);
      }
    }
  });
});

describe('photo records', () => {
  it('settings are validated with safe defaults', () => {
    expect(sanitizePhotoSettings(null)).toEqual(defaultPhotoSettings());
    const s = sanitizePhotoSettings({
      style: 'catalog', ratio: 'custom', custom: { w: 3, h: 2 }, framing: 'view', edge: 99999, background: 'javascript:alert(1)',
      walls: { left: false }, exterior: false, info: { title: '  標題  ', roomName: true, date: 'yes', note: 'x'.repeat(500) }, camera: { zoom: 1.5, x: 10, y: 20 },
    });
    expect(s.style).toBe('catalog');
    expect(s.custom).toEqual({ w: 3, h: 2 });
    expect(s.framing).toBe('view');
    expect(s.edge).toBe(20000);
    expect(s.background).toBeNull();
    expect(sanitizePhotoSettings({ background: null }).background).toBeNull();
    expect(s.walls).toEqual({ left: false, right: true });
    expect(s.exterior).toBe(false);
    expect(s.info).toEqual({ title: '標題', roomName: true, note: 'x'.repeat(200) });
    expect(s.camera).toEqual({ zoom: 1.5, x: 10, y: 20 });
    expect(sanitizePhotoSettings({ background: 'room' }).background).toBe('room');
    expect(sanitizePhotoSettings({ background: '#AbCdEf' }).background).toBe('#AbCdEf');
    expect(sanitizePhotoSettings({ style: 'evil', ratio: 'custom', custom: { w: 100, h: 1 } })).toMatchObject({ style: 'plain', ratio: 'custom' });
    expect(sanitizePhotoSettings({ ratio: 'custom', custom: { w: 100, h: 1 } }).custom).toBeUndefined();
  });

  it('a photo record needs its id and pictures', () => {
    expect(sanitizePhoto({ id: 'p', image: 'a' })).toBeUndefined();
    expect(sanitizePhoto({ id: '../x', image: 'a', thumb: 'b' })).toBeUndefined();
    const p = sanitizePhoto({ id: 'photo_1', image: 'img_1', thumb: 'th_1', name: '', tags: ['a', 'a', ' b ', ''], width: 0, type: 'image/gif', room: { id: 'room_1', name: '房' } })!;
    expect(p.name).toBe('照片');
    expect(p.tags).toEqual(['a', 'b']);
    expect(p.width).toBe(1);
    expect(p.type).toBe('image/png');
    expect(p.room).toEqual({ id: 'room_1', name: '房' });
  });
});

const png = (n = 0) => new Blob([PNG_1PX, new Uint8Array(n)], { type: 'image/png' });
/** Previews are WebP in the app; a real PNG here so backups accept the image header. */
const webp = () => png(3);

async function clearAll() {
  const d = await db();
  for (const s of ['rooms', 'furniture', 'collections', 'materials', 'drafts', 'blueprints', 'photos', 'kv', 'assets'] as const) await d.clear(s);
}

describe('photo album storage', () => {
  beforeEach(clearAll);

  it('saves, lists newest first, renames, tags, reports usage and deletes with its pictures', async () => {
    const a = await photosRepo.save({ name: '第一張', image: png(100), thumb: webp(), width: 1600, height: 900, room: { id: 'room_a', name: '客廳' }, settings: defaultPhotoSettings() });
    await new Promise((r) => setTimeout(r, 5));
    const b = await photosRepo.save({ name: '第二張', image: png(10), thumb: webp(), width: 800, height: 800, settings: { ...defaultPhotoSettings(), style: 'card' } });
    expect((await photosRepo.list()).map((p) => p.id)).toEqual([b.id, a.id]);
    expect(a.bytes).toBe(png(100).size + png(3).size);
    expect(await getAsset(a.image)).toBeTruthy();
    expect(await getAsset(a.thumb)).toBeTruthy();
    expect(a.room).toEqual({ id: 'room_a', name: '客廳' });

    const renamed = await photosRepo.patch(a.id, { name: '新名字', tags: ['明信片'] });
    expect(renamed).toMatchObject({ name: '新名字', tags: ['明信片'], image: a.image });
    expect(await photosRepo.usage()).toEqual({ count: 2, bytes: a.bytes + b.bytes });

    // a cover made from the photo is its own asset and stays
    const d = await db();
    await d.put('assets', { id: 'cover_copy', blob: webp(), type: 'image/webp', createdAt: 1 });
    await photosRepo.delete([a.id]);
    expect(await photosRepo.get(a.id)).toBeUndefined();
    expect(await getAsset(a.image)).toBeUndefined();
    expect(await getAsset(a.thumb)).toBeUndefined();
    expect(await getAsset('cover_copy')).toBeTruthy();
    expect(await getAsset(b.image)).toBeTruthy();
    expect(await photosRepo.usage()).toEqual({ count: 1, bytes: b.bytes });
  });

  it('refuses a picture over the size limit and writes nothing', async () => {
    const big = { size: PHOTO_MAX_BYTES + 1, type: 'image/png' } as Blob;
    await expect(photosRepo.save({ name: 'x', image: big, thumb: webp(), width: 1, height: 1, settings: defaultPhotoSettings() })).rejects.toThrow(/太大/);
    expect(await photosRepo.list()).toEqual([]);
    expect(await (await db()).count('assets')).toBe(0);
  });
});

describe('photos in world backups', () => {
  beforeEach(clearAll);
  const known: KnownContent = { furniture: () => true, material: () => true, exterior: () => true };

  it('round-trips photos with their pictures; light mode leaves them out; a photo without its picture is skipped', async () => {
    const p = await photosRepo.save({ name: '留念', image: png(50), thumb: webp(), width: 2, height: 1, room: { id: 'room_a', name: '客廳' }, settings: { ...defaultPhotoSettings(), style: 'postcard' }, tags: ['旅行'] });
    const { zip, manifest } = await buildBackup(await readWorld());
    expect(manifest.counts.photos).toBe(1);
    const light = await buildBackup(await readWorld(), { mode: 'light' });
    expect(light.manifest.counts.photos).toBe(0);
    expect(light.manifest.assets).toEqual([]);

    await clearAll();
    const parsed = await parseBackup(zip, known);
    expect(parsed.problems.filter((x) => x.level === 'error')).toEqual([]);
    await restoreReplace(parsed.world!);
    expect(await photosRepo.get(p.id)).toEqual(p);
    expect((await getAsset(p.image))?.size).toBe(png(50).size);

    // the picture is missing from the backup: that photo is skipped with a warning
    const entries = await unzip(zip);
    const broken = zipStore(entries.filter((e) => !e.path.includes(p.image)).map((e) => {
      if (e.path !== 'manifest.json') return e;
      const m = JSON.parse(new TextDecoder().decode(e.data));
      m.assets = m.assets.filter((a: { id: string }) => a.id !== p.image);
      for (const k of Object.keys(m.files)) if (k.includes(p.image)) delete m.files[k];
      return { path: e.path, data: new TextEncoder().encode(JSON.stringify(m)) };
    }));
    const q = await parseBackup(broken, known);
    expect(q.fatal).toBeUndefined();
    expect(q.counts.photos).toBe(0);
    expect(q.problems.some((x) => x.level === 'warn' && x.where.includes('留念'))).toBe(true);
  });

  it('an older backup without photos.json still restores', async () => {
    await photosRepo.save({ name: 'x', image: png(), thumb: webp(), width: 1, height: 1, settings: defaultPhotoSettings() });
    const { zip } = await buildBackup(await readWorld());
    const old = zipStore((await unzip(zip)).filter((e) => e.path !== 'data/photos.json').map((e) => {
      if (e.path !== 'manifest.json') return e;
      const m = JSON.parse(new TextDecoder().decode(e.data));
      delete m.files['data/photos.json'];
      delete m.counts.photos;
      return { path: e.path, data: new TextEncoder().encode(JSON.stringify(m)) };
    }));
    const q = await parseBackup(old, known);
    expect(q.fatal).toBeUndefined();
    expect(q.counts.photos).toBe(0);
  });
});
