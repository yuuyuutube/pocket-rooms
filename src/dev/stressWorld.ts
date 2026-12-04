/**
 * STAGE 4.7 performance fixture: fills a TEST world (`?world=<name>`) with long-term-use scale
 * content so loading, the collection, room switching, big scenes and backups can be measured.
 *
 *   const s = await import('/src/dev/stressWorld.ts'); await s.buildStressWorld();
 *
 * Everything is checked with the game's own validators before it is written. It refuses to run
 * in the player's world (no `?world=`) or in a test world that already has custom content.
 * Not part of the game UI; the build tree-shakes it away (nothing imports it).
 */
import { ALL_STORES, db, worldName } from '../data/db';
import { checkCustomMaterial, checkFurnitureDefinition } from '../model/furnitureSchema';
import { sanitizeRoom } from '../model/validate';
import { createRoom } from '../model/room';
import { sanitizeBlueprint, BLUEPRINT_SCHEMA_VERSION } from '../model/blueprint';
import { sanitizeCollection } from '../model/collection';
import { defaultPhotoSettings, sanitizePhoto } from '../model/photo';
import type { FurnitureInstance, Rotation } from '../model/types';

export interface StressScale {
  furniture: number;
  series: number;
  materials: number;
  rooms: number;
  /** Instances in each ordinary room. */
  perRoom: number;
  blueprints: number;
  photos: number;
}

export const STRESS_SCALE: StressScale = { furniture: 1100, series: 24, materials: 24, rooms: 56, perRoom: 60, blueprints: 320, photos: 120 };

type Rec = Record<string, unknown>;
const CATS = ['table', 'sofa', 'bed', 'storage', 'plant', 'light', 'food', 'appliance', 'small'] as const;
const TAGS = ['木', '金屬', '玻璃', '布', '甜點', '和風', '冬天', '夏天', '可愛', '復古', '植物', '溫泉', '節慶', '書房', '廚房', '浴室'];

const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

// ---- a tiny indexed-colour PNG encoder (no canvas: works in a hidden tab, ~1 ms per sprite)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b: Uint8Array) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(12 + data.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
/** Stored (uncompressed) zlib stream. */
function zlibStored(raw: Uint8Array) {
  const blocks = Math.ceil(raw.length / 65535) || 1;
  const out = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  out[0] = 0x78; out[1] = 0x01;
  let o = 2;
  for (let i = 0; i < blocks; i++) {
    const part = raw.subarray(i * 65535, Math.min(raw.length, (i + 1) * 65535));
    out[o++] = i === blocks - 1 ? 1 : 0;
    out[o++] = part.length & 0xff; out[o++] = part.length >> 8;
    out[o++] = ~part.length & 0xff; out[o++] = (~part.length >> 8) & 0xff;
    out.set(part, o); o += part.length;
  }
  let a = 1, b2 = 0;
  for (let i = 0; i < raw.length; i++) { a = (a + raw[i]) % 65521; b2 = (b2 + a) % 65521; }
  new DataView(out.buffer).setUint32(o, ((b2 << 16) | a) >>> 0);
  return out;
}
/** `pixel(x, y)` returns a palette index; `palette` is [r, g, b, a][]. */
function png(w: number, h: number, palette: number[][], pixel: (x: number, y: number) => number): Blob {
  const raw = new Uint8Array(h * (w + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw[y * (w + 1) + 1 + x] = pixel(x, y);
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, w); v.setUint32(4, h); ihdr[8] = 8; ihdr[9] = 3;
  const plte = new Uint8Array(palette.length * 3), trns = new Uint8Array(palette.length);
  palette.forEach(([r, g, b, al], i) => { plte.set([r, g, b], i * 3); trns[i] = al; });
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  return new Blob([sig, chunk('IHDR', ihdr), chunk('PLTE', plte), chunk('tRNS', trns), chunk('IDAT', zlibStored(raw)), chunk('IEND', new Uint8Array())] as BlobPart[], { type: 'image/png' });
}
const hsl = (h: number, s: number, l: number, a = 255) => {
  s /= 100; l /= 100;
  const f = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return [f(0), f(8), f(4), a];
};

/** A small iso box sprite (one per view), distinct per furniture so nothing dedupes away. */
function sprite(i: number, view: number, tall: number) {
  const W = 64, H = 80, hue = (i * 47 + view * 13) % 360;
  const pal = [[0, 0, 0, 0], hsl(hue, 60, 78), hsl(hue, 50, 62), hsl(hue, 45, 52), hsl((hue + 180) % 360, 50, 45)];
  const top = H - 10 - tall;
  return png(W, H, pal, (x, y) => {
    const dx = Math.abs(x - 32);
    if (y >= top - 16 + dx / 2 && y <= top + 16 - dx / 2) return dx < 3 && Math.abs(y - top) < 3 ? 4 : 1;
    if (y > top + 16 - dx / 2 && y <= H - 2 - dx / 2) return x < 32 ? 2 : 3;
    return 0;
  });
}

function gradient(w: number, h: number, seed: number) {
  const pal = Array.from({ length: 32 }, (_, k) => hsl((seed * 11 + k * 2) % 360, 65, 88 - k * 0.6));
  return png(w, h, pal, (x, y) => Math.min(31, Math.floor(((x / w + y / h) / 2) * 32)));
}

function assertTestWorld() {
  if (!worldName()) throw new Error('stress world: only in a test world (?world=name)');
}

/** Writes in chunks so one transaction never holds thousands of blobs. */
async function putMany(store: (typeof ALL_STORES)[number], values: unknown[], chunk = 200) {
  const d = await db();
  for (let i = 0; i < values.length; i += chunk) {
    const tx = d.transaction(store, 'readwrite');
    for (const v of values.slice(i, i + chunk)) void tx.store.put(v as never);
    await tx.done;
  }
}

export async function buildStressWorld(scale: StressScale = STRESS_SCALE, log: (m: string) => void = console.log) {
  assertTestWorld();
  const d = await db();
  if ((await d.count('furniture')) > 0 || (await d.count('blueprints')) > 0) throw new Error('stress world: this test world already has custom content');
  const t0 = performance.now();
  const rand = rng(47);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)];
  const now = Date.now();

  // ---- series
  const series = Array.from({ length: scale.series }, (_, s) => ({
    id: `stress.s${String(s).padStart(2, '0')}`, name: `壓力系列 ${s + 1}`, color: `#${((s * 2654435761) >>> 8 & 0xffffff).toString(16).padStart(6, '0')}`,
    builtIn: false, items: [] as string[], createdAt: now, updatedAt: now,
  }));

  // ---- furniture + images (4 views each)
  const assets: Rec[] = [];
  const furniture: Rec[] = [];
  for (let i = 0; i < scale.furniture; i++) {
    const cat = CATS[i % CATS.length];
    const small = cat === 'small' || cat === 'food';
    const table = cat === 'table' || cat === 'storage';
    const w = small ? 0.5 : i % 5 === 0 ? 2 : 1;
    const h = small ? 0.4 : table ? 0.8 : 0.5 + (i % 7) * 0.2;
    const views: Rec = {};
    for (let v = 0; v < 4; v++) {
      const id = `stress-img-${i}-${v}`;
      assets.push({ id, blob: sprite(i, v, Math.round(h * 12)), type: 'image/png', createdAt: now - 3 * 86400000 });
      views[String(v)] = { assetId: id, anchor: { x: 32, y: 72 }, scale: 1.2 };
    }
    const s = series[i % series.length];
    const def: Rec = {
      id: `stress.f${String(i).padStart(4, '0')}`, schemaVersion: 2, name: `${s.name}·${cat}${i}`, category: cat, collectionId: s.id,
      tags: [pick(TAGS), pick(TAGS)], art: { kind: 'image', views }, footprint: { w, d: small ? 0.5 : 1 }, height: h,
      availableRotations: [0, 1, 2, 3], placementType: 'floor', collisionType: 'solid',
      stackTags: small ? ['small'] : [], placementModes: small ? ['ground', 'surface'] : ['ground'],
      surfaces: table ? [{ id: 'top', name: '桌面', rect: { x0: 0.05, y0: 0.05, x1: w - 0.05, y1: 0.95 }, z: h, accepts: ['small'] }] : [],
      variants: [], createdAt: now - i * 60000, updatedAt: now - i * 60000,
    };
    const r = checkFurnitureDefinition(def, { assets: () => true });
    if (!r.value) throw new Error(`furniture ${def.id}: ${JSON.stringify(r.issues.filter((x) => x.level === 'error'))}`);
    furniture.push(r.value as unknown as Rec);
    s.items.push(String(def.id));
    if (i % 100 === 99) log(`furniture ${i + 1}`);
  }

  // ---- floors / wallpapers
  const materials: Rec[] = [];
  for (let m = 0; m < scale.materials; m++) {
    const id = `stress-mat-${m}`;
    assets.push({ id, blob: png(64, 64, [hsl(m * 29, 45, 82), hsl(m * 29, 40, 70)], (x, y) => ((x < 32) === (y < 32) ? 1 : 0)), type: 'image/png', createdAt: now - 3 * 86400000 });
    const r = checkCustomMaterial({ id: `stress.m${m}`, kind: m % 2 ? 'wallpaper' : 'floor', name: `壓力素材 ${m}`, swatch: '#e8d8c8', custom: true, schemaVersion: 2, assetId: id, repeat: 1, mode: 'flat', fit: 'repeat', collectionId: series[m % series.length].id, tags: [], createdAt: now, updatedAt: now }, { assets: () => true });
    if (!r.value) throw new Error(`material ${m}: ${JSON.stringify(r.issues)}`);
    materials.push(r.value as unknown as Rec);
  }
  const floors = materials.filter((m) => m.kind === 'floor').map((m) => String(m.id));
  const papers = materials.filter((m) => m.kind === 'wallpaper').map((m) => String(m.id));

  // ---- rooms
  const fid = (i: number) => String(furniture[i % furniture.length].id);
  const plain = furniture.filter((f) => !(f.stackTags as string[]).length && !(f.surfaces as unknown[]).length && (f.footprint as { w: number }).w === 1);
  const tables = furniture.filter((f) => (f.surfaces as unknown[]).length && (f.footprint as { w: number }).w === 1);
  const smalls = furniture.filter((f) => (f.stackTags as string[]).length);
  let seq = 0;
  const inst = (furnitureId: string, x: number, y: number, z = 0, extra: Partial<FurnitureInstance> = {}): FurnitureInstance =>
    ({ instanceId: `si_${(seq++).toString(36)}`, furnitureId, rotation: (seq % 4) as Rotation, position: { x, y, z }, ...extra });

  const rooms: Rec[] = [];
  for (let r = 0; r < scale.rooms; r++) {
    const size = 8 + (r % 9);
    const room = createRoom(`壓力房間 ${r + 1}`, size, size);
    room.floorData.tiles = room.floorData.tiles.map(() => pick(floors));
    room.wallData.left.wallpaper = pick(papers);
    room.wallData.right.wallpaper = pick(papers);
    const items: FurnitureInstance[] = [];
    // tables with a small item on top, then single furniture, on a 2-tile grid
    for (let y = 0; y + 1 < size && items.length < scale.perRoom; y += 2) {
      for (let x = 0; x + 1 < size && items.length < scale.perRoom; x += 2) {
        if ((x + y) % 4 === 0) {
          const t = inst(String(pick(tables).id), x, y);
          items.push(t, inst(String(pick(smalls).id), 0, 0, 0, { rotation: 0, parentInstanceId: t.instanceId, surfaceId: 'top', localPosition: { x: 0.5, y: 0.5 } }));
        } else items.push(inst(String(pick(plain).id), x, y));
      }
    }
    room.furnitureInstances = items;
    room.updatedAt = now - r * 3600000;
    rooms.push(sanitizeRoom(room) as unknown as Rec);
  }

  // one big multi-level build: towers, a floating thin-plate deck, a loft with furniture on it,
  // a ground floor of identical furniture and tables carrying small items
  {
    const S = 24;
    const room = createRoom('壓力建築 24×24', S, S);
    room.wallData.height = 6;
    const items: FurnitureInstance[] = [];
    for (let x = 0; x < 12; x += 2) for (let y = 0; y < 12; y += 2) {
      const tall = 1 + ((x + y) % 4);
      for (let z = 0; z < tall; z++) items.push(inst('blk-cube', x, y, z, { variant: 'sky', rotation: 0 }));
    }
    for (let x = 12; x < S; x++) for (let y = 0; y < 12; y++) items.push(inst('blk-plate', x, y, 2.5, { variant: (x + y) % 2 ? 'glass-mint' : 'milk', rotation: 0 }));
    for (let x = 0; x < 12; x += 2) for (let y = 12; y < S; y += 2) {
      const plate = inst('blk-big-plate', x, y, 2, { variant: 'maple', rotation: 0 });
      items.push(plate, inst(String(pick(plain).id), 0, 0, 0, { rotation: 0, parentInstanceId: plate.instanceId, surfaceId: 'top', localPosition: { x: 1, y: 1 } }));
    }
    const same = String(plain[0].id);
    for (let x = 12; x < S; x++) for (let y = 12; y < S; y++) {
      if ((x + y) % 3 === 0) {
        const t = inst(String(tables[0].id), x, y);
        items.push(t, inst(String(smalls[0].id), 0, 0, 0, { rotation: 0, parentInstanceId: t.instanceId, surfaceId: 'top', localPosition: { x: 0.5, y: 0.5 } }));
      } else items.push(inst(same, x, y, 0, { rotation: 0 }));
    }
    room.furnitureInstances = items;
    room.updatedAt = now;
    rooms.unshift(sanitizeRoom(room) as unknown as Rec);
    log(`big room: ${items.length} instances`);
  }

  // ---- blueprints
  const blueprints: Rec[] = [];
  for (let b = 0; b < scale.blueprints; b++) {
    const n = 3 + (b % 10);
    const items = Array.from({ length: n }, (_, k) => ({ key: `k${k}`, furnitureId: fid(b * 7 + k), rotation: 0, position: { x: k % 4, y: Math.floor(k / 4), z: 0 } }));
    const bp = sanitizeBlueprint({
      id: `stress.bp${b}`, schemaVersion: BLUEPRINT_SCHEMA_VERSION, name: `壓力藍圖 ${b + 1}`, category: 'furniture-set', tags: [pick(TAGS)],
      createdAt: now - b * 60000, updatedAt: now - b * 60000, version: 1, origin: { kind: 'center' }, anchor: { x: 2, y: 1.5, z: 0 }, bounds: { w: 4, d: 3, h: 1.5 }, items,
    });
    if (!bp) throw new Error(`blueprint ${b}`);
    blueprints.push(bp as unknown as Rec);
  }

  // ---- photos (720×480 + 180×120 preview)
  const photos: Rec[] = [];
  for (let p = 0; p < scale.photos; p++) {
    const image = gradient(720, 480, p);
    const thumb = gradient(180, 120, p);
    const ids = [`stress-photo-${p}`, `stress-photo-${p}-t`];
    assets.push({ id: ids[0], blob: image, type: 'image/png', createdAt: now }, { id: ids[1], blob: thumb, type: 'image/png', createdAt: now });
    const room = rooms[p % rooms.length];
    const rec = sanitizePhoto({ id: `stress.photo${p}`, name: `照片 ${p + 1}`, tags: [], createdAt: now - p * 3600000, image: ids[0], thumb: ids[1], width: 720, height: 480, bytes: image.size + thumb.size, type: 'image/png', room: { id: room.id, name: room.name }, settings: defaultPhotoSettings() });
    if (!rec) throw new Error(`photo ${p}`);
    photos.push(rec as unknown as Rec);
  }

  for (const s of series) if (!sanitizeCollection(s)) throw new Error(`series ${s.id}`);
  log(`generated in ${Math.round(performance.now() - t0)} ms; writing ${assets.length} images`);

  await putMany('assets', assets);
  await putMany('furniture', furniture);
  await putMany('materials', materials);
  await putMany('collections', series);
  await putMany('rooms', rooms);
  await putMany('blueprints', blueprints);
  await putMany('photos', photos);
  await d.put('kv', furniture.slice(0, 40).map((f) => f.id), 'favorites');
  await d.put('kv', String(rooms[0].id), 'lastRoom');

  const counts = { furniture: furniture.length, images: assets.length, rooms: rooms.length, bigRoom: (rooms[0].furnitureInstances as unknown[]).length, blueprints: blueprints.length, photos: photos.length, series: series.length, materials: materials.length };
  log(`done in ${Math.round(performance.now() - t0)} ms ${JSON.stringify(counts)}`);
  return counts;
}
