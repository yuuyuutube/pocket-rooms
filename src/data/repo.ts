import type { FurnitureDefinition, RoomData } from '../model/types';
import { db, kvGet, kvSet } from './db';
import { migrateRoom } from '../model/validate';

export interface RoomMeta {
  id: string;
  name: string;
  size: { w: number; d: number };
  thumbnail?: string;
  createdAt: number;
  updatedAt: number;
  count: number;
}

export const roomsRepo = {
  async list(): Promise<RoomMeta[]> {
    const all = await (await db()).getAll('rooms');
    return all
      .map((r) => ({ id: r.id, name: r.name, size: r.size, thumbnail: r.thumbnail, createdAt: r.createdAt, updatedAt: r.updatedAt, count: r.furnitureInstances.length }))
      .sort((a, b) => a.createdAt - b.createdAt);
  },
  async get(id: string): Promise<RoomData | undefined> {
    const r = await (await db()).get('rooms', id);
    return r ? migrateRoom(r) : undefined;
  },
  async put(room: RoomData) {
    await (await db()).put('rooms', room);
  },
  async delete(id: string) {
    await (await db()).delete('rooms', id);
  },
  async count() {
    return (await db()).count('rooms');
  },
};

export const furnitureRepo = {
  async list(): Promise<FurnitureDefinition[]> {
    return (await db()).getAll('furniture');
  },
  async put(def: FurnitureDefinition) {
    await (await db()).put('furniture', def);
  },
  async delete(id: string) {
    await (await db()).delete('furniture', id);
  },
};

export const prefs = {
  favorites: () => kvGet<string[]>('favorites', []),
  setFavorites: (ids: string[]) => kvSet('favorites', ids),
  recents: () => kvGet<string[]>('recents', []),
  setRecents: (ids: string[]) => kvSet('recents', ids),
  lastRoom: () => kvGet<string | null>('lastRoom', null),
  setLastRoom: (id: string) => kvSet('lastRoom', id),
  seeded: () => kvGet<boolean>('seeded', false),
  setSeeded: () => kvSet('seeded', true),
  /** Highest sample-room batch already delivered (1 = first release). */
  seedLevel: () => kvGet<number>('seedLevel', 1),
  setSeedLevel: (n: number) => kvSet('seedLevel', n),
};
