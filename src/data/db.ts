/**
 * IndexedDB schema. Each store holds versioned records with stable ids.
 *  rooms       RoomData
 *  furniture   user FurnitureDefinition (built-ins live in code)
 *  collections user CollectionDef
 *  assets      { id, blob, type, createdAt } image blobs (covers, user furniture art)
 *  kv          small settings / favourites / recents
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { CollectionDef, FurnitureDefinition, RoomData } from '../model/types';

export interface AssetRecord {
  id: string;
  blob: Blob;
  type: string;
  createdAt: number;
}

interface PocketDB extends DBSchema {
  rooms: { key: string; value: RoomData };
  furniture: { key: string; value: FurnitureDefinition };
  collections: { key: string; value: CollectionDef };
  assets: { key: string; value: AssetRecord };
  kv: { key: string; value: unknown };
}

export const DB_NAME = 'pocket-rooms';
const DB_VERSION = 1;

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
