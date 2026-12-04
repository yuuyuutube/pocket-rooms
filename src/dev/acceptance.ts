/**
 * STAGE 4.7 acceptance helpers (§17.6 world backup round trip). Dev only, run from the console
 * of a TEST world (`?world=<name>`); nothing in the game imports this file.
 *
 *   // world A (a stress world or any test world with content)
 *   const a = await import('/src/dev/acceptance.ts');
 *   await a.enrichForBackup(window.__studio);       // drafts, snapshot, archive, favourites, covers
 *   await a.stashFullBackup();                      // full backup + fingerprint into Cache Storage
 *   // world B: open `?world=<fresh name>`, then
 *   await a.restoreStashed(window.__studio);        // the same steps as the restore UI, then reload
 *   await a.compareWithStash();                     // after the reload: every record / asset / setting
 *
 * The backup never passes through the player's world: Cache Storage only carries the file
 * between two test worlds of the same origin.
 */
import { ALL_STORES, db, worldName } from '../data/db';
import { buildBackup, countWorld, parseBackup, readWorld, restoreReplace, type WorldSnapshot } from '../data/backup';
import { draftsRepo } from '../data/repo';
import { photosRepo } from '../data/photos';
import { knownContent } from '../ui/WorldBackup';
import type { Studio } from '../studio/studio';

const CACHE = 'pocket-rooms-acceptance';

function testWorldOnly() {
  if (!worldName()) throw new Error('acceptance helpers only run in a test world (?world=<name>)');
}

/** JSON with sorted object keys, so equal records compare equal whatever order they were built in. */
export function canonical(v: unknown): string {
  return JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, (x as Record<string, unknown>)[k]])) : x));
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface Fingerprint {
  records: Record<string, Record<string, string>>;
  assets: Record<string, string>;
  kv: Record<string, string>;
}

export async function fingerprint(w: WorldSnapshot): Promise<Fingerprint> {
  const records: Fingerprint['records'] = {};
  for (const [store, list] of Object.entries(w.records)) records[store] = Object.fromEntries((list as Array<{ id: string }>).map((r) => [r.id, canonical(r)]));
  const assets: Fingerprint['assets'] = {};
  for (const a of w.assets) assets[a.id] = await sha256(a.bytes);
  return { records, assets, kv: Object.fromEntries(w.kv.map(([k, v]) => [k, canonical(v)])) };
}

export interface FingerprintDiff {
  stores: Record<string, { n: number; missing: string[]; changed: string[]; extra: string[] }>;
  assets: { n: number; missing: string[]; changed: string[]; extra: string[] };
  kv: string[];
  same: boolean;
}

export function diffFingerprints(want: Fingerprint, got: Fingerprint, ignoreKv: string[] = []): FingerprintDiff {
  const cmp = (a: Record<string, string>, b: Record<string, string>) => ({
    n: Object.keys(b).length,
    missing: Object.keys(a).filter((id) => !(id in b)),
    changed: Object.keys(a).filter((id) => id in b && a[id] !== b[id]),
    extra: Object.keys(b).filter((id) => !(id in a)),
  });
  const stores: FingerprintDiff['stores'] = {};
  for (const s of new Set([...Object.keys(want.records), ...Object.keys(got.records)])) stores[s] = cmp(want.records[s] ?? {}, got.records[s] ?? {});
  const assets = cmp(want.assets, got.assets);
  const kv = [...new Set([...Object.keys(want.kv), ...Object.keys(got.kv)])].filter((k) => !ignoreKv.includes(k) && want.kv[k] !== got.kv[k]);
  const clean = (d: { missing: string[]; changed: string[]; extra: string[] }) => !d.missing.length && !d.changed.length && !d.extra.length;
  return { stores, assets, kv, same: Object.values(stores).every(clean) && clean(assets) && !kv.length };
}

/**
 * Adds what a long-used world has and a generated one lacks: a room snapshot, archived
 * furniture still placed in rooms, favourites, furniture and floor drafts, a photo as a room
 * cover and as a series cover.
 */
export async function enrichForBackup(studio: Studio): Promise<Record<string, unknown>> {
  testWorldOnly();
  const cat = studio.catalog;
  const custom = cat.all().filter((d) => !cat.isBuiltIn(d.id));
  const rooms = await (await db()).getAll('rooms');
  const placed = new Set(rooms.flatMap((r) => r.furnitureInstances.map((i) => i.furnitureId)));
  const archive = custom.filter((d) => placed.has(d.id) && !d.archived).slice(0, 5);
  for (const d of archive) await cat.archiveFurniture(d.id, true);
  for (const d of custom.slice(10, 16)) if (!studio.state.favorites.includes(d.id)) studio.toggleFavorite(d.id);
  const room = studio.state.room;
  const snap = await studio.createSnapshot(room.id, 'acceptance');
  const now = Date.now();
  const def = custom[20];
  await draftsRepo.put({ id: 'draft-acceptance-furniture', kind: 'furniture', data: { ...def, name: `${def.name} 草稿` }, publishedId: def.id, savedAt: now });
  const mat = (await (await db()).getAll('materials'))[0];
  if (mat) await draftsRepo.put({ id: 'draft-acceptance-floor', kind: mat.kind, data: { ...mat, name: `${mat.name} 草稿` }, savedAt: now });
  const photos = await photosRepo.list();
  if (photos[0]) await studio.setCover(photos[0].image);
  const series = cat.collections.find((c) => !c.builtIn);
  if (series && photos[1]) await cat.saveCollection({ ...series, cover: photos[1].image });
  await studio.saveNow();
  return { archived: archive.map((d) => d.id), favourites: studio.state.favorites.length, snapshot: snap?.id, roomCover: photos[0]?.image, seriesCover: series && photos[1] ? `${series.id} <- ${photos[1].image}` : undefined };
}

/** Full backup of this test world plus its fingerprint, kept in Cache Storage for world B. */
export async function stashFullBackup(): Promise<{ bytes: number; counts: ReturnType<typeof countWorld> }> {
  testWorldOnly();
  const w = await readWorld();
  const { zip } = await buildBackup(w, { mode: 'full' });
  const cache = await caches.open(CACHE);
  await cache.put('/backup.zip', new Response(zip as BlobPart));
  await cache.put('/fingerprint.json', new Response(JSON.stringify(await fingerprint(w))));
  return { bytes: zip.byteLength, counts: countWorld(w) };
}

export async function stashedBackup(): Promise<Uint8Array> {
  const r = await (await caches.open(CACHE)).match('/backup.zip');
  if (!r) throw new Error('no stashed backup');
  return new Uint8Array(await r.arrayBuffer());
}

/** Restores the stashed backup over THIS test world, exactly as the restore UI does, then reloads. */
export async function restoreStashed(studio: Studio) {
  testWorldOnly();
  const p = await parseBackup(await stashedBackup(), knownContent(studio.catalog));
  if (!p.world) throw new Error(p.fatal ?? 'backup has no world');
  await studio.saveNow();
  studio.freeze();
  try {
    await restoreReplace(p.world);
  } catch (e) {
    studio.freeze(false);
    throw e;
  }
  setTimeout(() => location.reload(), 50);
}

/** After the reload: this world against the stashed fingerprint. */
export async function compareWithStash(ignoreKv: string[] = []): Promise<FingerprintDiff> {
  testWorldOnly();
  const r = await (await caches.open(CACHE)).match('/fingerprint.json');
  if (!r) throw new Error('no stashed fingerprint');
  return diffFingerprints((await r.json()) as Fingerprint, await fingerprint(await readWorld()), ignoreKv);
}

export async function clearStash() {
  await caches.delete(CACHE);
}

/** Every store of this test world is present (the backup format covers all of them). */
export const STORES = ALL_STORES;
