/**
 * IndexedDB schema. Each store holds versioned records with stable ids.
 *  rooms       RoomData
 *  furniture   user FurnitureDefinition (built-ins live in code)
 *  collections user CollectionDef
 *  assets      { id, blob, type, createdAt } image blobs (covers, user furniture art)
 *  kv          small settings / favourites / recents
 *  drafts      FURNITURE LAB work in progress (v2): never read by rooms
 *  materials   published custom floors / wallpapers (v2)
 *  blueprints  BLUEPRINT library (v3, STAGE 4.4)
 *  photos      PHOTO ALBUM records (v4, STAGE 4.5); pictures live in `assets`
 *
 * Upgrades only ever add stores; existing records are never rewritten by an upgrade.
 * Every store except `kv` and `assets` uses `id` as its key path; WORLD BACKUP relies on that
 * (see docs/DATA_MIGRATION.md before adding a store).
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { CollectionDef, CustomMaterial, FurnitureDefinition, RoomData } from '../model/types';
import type { Blueprint } from '../model/blueprint';
import type { PhotoRecord } from '../model/photo';

export interface AssetRecord {
  id: string;
  blob: Blob;
  type: string;
  createdAt: number;
}

/** One FURNITURE LAB work item. `data` is a definition or material in progress. */
export interface DraftRecord {
  id: string;
  kind: 'furniture' | 'floor' | 'wallpaper';
  data: FurnitureDefinition | CustomMaterial;
  /** Id of the published item this draft edits (undefined: never published). */
  publishedId?: string;
  savedAt: number;
}

interface PocketDB extends DBSchema {
  rooms: { key: string; value: RoomData };
  furniture: { key: string; value: FurnitureDefinition };
  collections: { key: string; value: CollectionDef };
  assets: { key: string; value: AssetRecord };
  kv: { key: string; value: unknown };
  drafts: { key: string; value: DraftRecord };
  materials: { key: string; value: CustomMaterial };
  blueprints: { key: string; value: Blueprint };
  photos: { key: string; value: PhotoRecord };
}

/**
 * `?world=<name>` opens a separate world (its own database): restore tests, experiments.
 * The default world is the plain `pocket-rooms` database.
 */
export function worldName(): string {
  if (typeof location === 'undefined') return '';
  const w = new URLSearchParams(location.search).get('world');
  return w && /^[a-z0-9-]{1,32}$/.test(w) ? w : '';
}
export const DB_NAME = worldName() ? `pocket-rooms--${worldName()}` : 'pocket-rooms';
export const DB_VERSION = 4;
/** Stores whose records are `{ id, ... }` objects, in restore order. */
export const RECORD_STORES = ['rooms', 'furniture', 'collections', 'materials', 'drafts', 'blueprints', 'photos'] as const;
export type RecordStore = (typeof RECORD_STORES)[number];
export const ALL_STORES = [...RECORD_STORES, 'kv', 'assets'] as const;

let dbp: Promise<IDBPDatabase<PocketDB>> | undefined;

export function db(): Promise<IDBPDatabase<PocketDB>> {
  if (!dbp) {
    dbp = openDB<PocketDB>(DB_NAME, DB_VERSION, {
      upgrade(d) {
        if (!d.objectStoreNames.contains('rooms')) d.createObjectStore('rooms', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('furniture')) d.createObjectStore('furniture', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('collections')) d.createObjectStore('collections', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('assets')) d.createObjectStore('assets', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
        if (!d.objectStoreNames.contains('drafts')) d.createObjectStore('drafts', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('materials')) d.createObjectStore('materials', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('blueprints')) d.createObjectStore('blueprints', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos', { keyPath: 'id' });
      },
    });
  }
  return dbp;
}

export async function kvGet<T>(key: string, fallback: T): Promise<T> {
  const v = (await (await db()).get('kv', key)) as T | undefined;
  return v === undefined ? fallback : v;
}

export async function kvSet(key: string, value: unknown) {
  await (await db()).put('kv', value, key);
}
