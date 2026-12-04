/**
 * WORLD BACKUP storage care (STAGE 4.6): how much each kind of content uses, and a safe
 * cleanup of images and automatic thumbnails nothing refers to any more.
 *
 * An image counts as used when ANY record or setting mentions its id: rooms and their
 * snapshots, furniture (archived included), floors and wallpapers, series, workshop drafts,
 * blueprints, album photos, covers, installed pack history, preferences. Images younger than
 * a day are never removed (a workshop session may not have saved its draft yet).
 */
import { ALL_STORES, RECORD_STORES, db, type RecordStore } from './db';
import { release } from './assets';
import { stringsOf } from './worldMerge';

type Rec = Record<string, unknown>;
const enc = new TextEncoder();
const size = (v: unknown) => enc.encode(JSON.stringify(v) ?? '').length;

export const CLEAN_GRACE_MS = 24 * 60 * 60 * 1000;
export const USAGE_KINDS = ['rooms', 'furniture', 'photos', 'drafts', 'blueprints', 'settings', 'unused'] as const;
export type UsageKind = (typeof USAGE_KINDS)[number];

export interface WorldIndex {
  records: Record<RecordStore, Rec[]>;
  kv: Array<[string, unknown]>;
  /** Image metadata only (the bytes are not read). */
  assets: Array<{ id: string; size: number; createdAt: number }>;
}

export interface WorldUsage {
  bytes: Record<UsageKind, number>;
  total: number;
  counts: { rooms: number; snapshots: number; furniture: number; photos: number; drafts: number; blueprints: number; images: number };
}

export interface Unused {
  assets: Array<{ id: string; size: number }>;
  /** Automatic thumbnails (kv) of rooms that no longer exist. */
  thumbs: string[];
  bytes: number;
}

/** Reads every store, images as metadata only. */
export async function readIndex(): Promise<WorldIndex> {
  const d = await db();
  const tx = d.transaction([...ALL_STORES], 'readonly');
  const index = await indexIn(tx as never);
  await tx.done;
  return index;
}

type AnyTx = { objectStore(name: string): { getAll(): Promise<unknown[]>; getAllKeys(): Promise<IDBValidKey[]> } };
async function indexIn(tx: AnyTx): Promise<WorldIndex> {
  const records = {} as Record<RecordStore, Rec[]>;
  const lists = await Promise.all(RECORD_STORES.map((s) => tx.objectStore(s).getAll()));
  RECORD_STORES.forEach((s, i) => { records[s] = lists[i] as Rec[]; });
  const [keys, vals, assets] = await Promise.all([tx.objectStore('kv').getAllKeys(), tx.objectStore('kv').getAll(), tx.objectStore('assets').getAll()]);
  return {
    records,
    kv: keys.map((k, i) => [String(k), vals[i]] as [string, unknown]),
    assets: (assets as Array<{ id: string; blob?: Blob; createdAt?: number }>).map((a) => ({ id: a.id, size: a.blob?.size ?? 0, createdAt: a.createdAt ?? 0 })),
  };
}

/** Bytes per kind; each image is counted once, under the first kind that uses it. */
export function worldUsage(w: WorldIndex): WorldUsage {
  const R = w.records;
  const rooms = R.rooms.filter((r) => !r.snapshot), snaps = R.rooms.filter((r) => r.snapshot);
  const thumbs = w.kv.filter(([k]) => k.startsWith('thumb:'));
  const settings = w.kv.filter(([k]) => !k.startsWith('thumb:'));
  const owners: Array<[UsageKind, unknown]> = [
    ['photos', R.photos],
    ['furniture', [R.furniture, R.materials, R.collections]],
    ['drafts', R.drafts],
    ['blueprints', R.blueprints],
    ['rooms', [R.rooms, thumbs]],
    ['settings', settings],
  ];
  const bytes = Object.fromEntries(USAGE_KINDS.map((k) => [k, 0])) as Record<UsageKind, number>;
  bytes.rooms = size(R.rooms) + size(thumbs);
  bytes.furniture = size(R.furniture) + size(R.materials) + size(R.collections);
  bytes.photos = size(R.photos);
  bytes.drafts = size(R.drafts);
  bytes.blueprints = size(R.blueprints);
  bytes.settings = size(settings);
  const used = owners.map(([k, v]) => [k, stringsOf(v)] as const);
  for (const a of w.assets) {
    const owner = used.find(([, s]) => s.has(a.id));
    bytes[owner ? owner[0] : 'unused'] += a.size;
  }
  const total = USAGE_KINDS.reduce((s, k) => s + bytes[k], 0);
  return {
    bytes, total,
    counts: { rooms: rooms.length, snapshots: snaps.length, furniture: R.furniture.length + R.materials.length, photos: R.photos.length, drafts: R.drafts.length, blueprints: R.blueprints.length, images: w.assets.length },
  };
}

/** Images nothing refers to (older than the grace period) and thumbnails of deleted rooms. */
export function findUnused(w: WorldIndex, now = Date.now()): Unused {
  const strings = new Set<string>();
  for (const s of RECORD_STORES) stringsOf(w.records[s], strings);
  stringsOf(w.kv.map(([, v]) => v), strings);
  const roomIds = new Set(w.records.rooms.filter((r) => !r.snapshot).map((r) => String(r.id)));
  const assets = w.assets.filter((a) => !strings.has(a.id) && now - a.createdAt > CLEAN_GRACE_MS).map((a) => ({ id: a.id, size: a.size }));
  const thumbs = w.kv.filter(([k]) => k.startsWith('thumb:') && !roomIds.has(k.slice(6))).map(([k]) => k);
  const bytes = assets.reduce((s, a) => s + a.size, 0) + thumbs.reduce((s, k) => s + size(w.kv.find(([x]) => x === k)?.[1]), 0);
  return { assets, thumbs, bytes };
}

/**
 * Removes unused images and stale thumbnails. The references are read again INSIDE the
 * write transaction, so anything saved meanwhile is respected.
 */
export async function cleanUnused(now = Date.now()): Promise<Unused> {
  const d = await db();
  const tx = d.transaction([...ALL_STORES], 'readwrite');
  const index = await indexIn(tx as never);
  const unused = findUnused(index, now);
  await Promise.all([
    ...unused.assets.map((a) => tx.objectStore('assets').delete(a.id)),
    ...unused.thumbs.map((k) => tx.objectStore('kv').delete(k)),
    tx.done,
  ]);
  for (const a of unused.assets) release(a.id);
  return unused;
}

/** Browser storage estimate (undefined when the browser does not tell). */
export async function storageEstimate(): Promise<{ usage: number; quota: number } | undefined> {
  try {
    const e = await navigator.storage?.estimate?.();
    return e?.quota ? { usage: e.usage ?? 0, quota: e.quota } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A gentle reminder, never a warning: only when the last full backup is old (or there was
 * none) AND rooms changed after it, and the world has something worth keeping.
 */
export function backupReminder(w: WorldIndex, lastFull: number, now = Date.now()): boolean {
  const rooms = w.records.rooms.filter((r) => !r.snapshot);
  const changedSince = rooms.filter((r) => Number(r.updatedAt) > lastFull).length + w.records.furniture.filter((f) => Number(f.updatedAt) > lastFull).length;
  const old = !lastFull || now - lastFull > 30 * 24 * 60 * 60 * 1000;
  return old && changedSince >= 5;
}
