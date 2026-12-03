import type { CollectionDef, CustomMaterial, FurnitureDefinition, RoomData, RoomOrigin } from '../model/types';
import { db, kvGet, kvSet, type DraftRecord } from './db';
import { migrateRoom } from '../model/validate';

export interface RoomMeta {
  id: string;
  name: string;
  size: { w: number; d: number };
  thumbnail?: string;
  createdAt: number;
  updatedAt: number;
  count: number;
  categoryId?: string;
  tags: string[];
  favorite: boolean;
  archived: boolean;
  lastOpenedAt?: number;
  origin?: RoomOrigin;
  /** Number of snapshots kept for this room. */
  snapshots: number;
}

export interface SnapshotMeta { id: string; of: string; at: number; label?: string; name: string; count: number; size: { w: number; d: number } }

const meta = (r: RoomData, snaps: number): RoomMeta => ({
  id: r.id, name: r.name, size: r.size, thumbnail: r.thumbnail, createdAt: r.createdAt, updatedAt: r.updatedAt,
  count: r.furnitureInstances.length, categoryId: r.categoryId, tags: r.tags ?? [], favorite: !!r.favorite, archived: !!r.archived,
  lastOpenedAt: r.lastOpenedAt, origin: r.origin, snapshots: snaps,
});

export const roomsRepo = {
  /** Rooms (snapshots excluded), oldest first. */
  async list(): Promise<RoomMeta[]> {
    const all = await (await db()).getAll('rooms');
    const snaps = new Map<string, number>();
    for (const r of all) if (r.snapshot) snaps.set(r.snapshot.of, (snaps.get(r.snapshot.of) ?? 0) + 1);
    return all
      .filter((r) => !r.snapshot)
      .map((r) => meta(r, snaps.get(r.id) ?? 0))
      .sort((a, b) => a.createdAt - b.createdAt);
  },
  /** Snapshots of one room, newest first. */
  async snapshots(roomId: string): Promise<SnapshotMeta[]> {
    const all = await (await db()).getAll('rooms');
    return all
      .filter((r) => r.snapshot?.of === roomId)
      .map((r) => ({ id: r.id, of: roomId, at: r.snapshot!.at, label: r.snapshot!.label, name: r.name, count: r.furnitureInstances.length, size: r.size }))
      .sort((a, b) => b.at - a.at);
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
  /** Every room record including snapshots (furniture usage checks and migrations). */
  async allRecords(): Promise<RoomData[]> {
    return (await (await db()).getAll('rooms')).map(migrateRoom);
  },
  /** Real rooms only (snapshots excluded). */
  async roomCount() {
    return (await (await db()).getAll('rooms')).filter((r) => !r.snapshot).length;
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

export const collectionsRepo = {
  async list(): Promise<CollectionDef[]> {
    return (await db()).getAll('collections');
  },
  async put(c: CollectionDef) {
    await (await db()).put('collections', c);
  },
  async delete(id: string) {
    await (await db()).delete('collections', id);
  },
};

export const materialsRepo = {
  async list(): Promise<CustomMaterial[]> {
    return (await db()).getAll('materials');
  },
  async put(m: CustomMaterial) {
    await (await db()).put('materials', m);
  },
};

/** FURNITURE LAB drafts. Rooms never read these. */
export const draftsRepo = {
  async list(): Promise<DraftRecord[]> {
    return (await (await db()).getAll('drafts')).sort((a, b) => b.savedAt - a.savedAt);
  },
  async get(id: string) {
    return (await db()).get('drafts', id);
  },
  async put(d: DraftRecord) {
    await (await db()).put('drafts', d);
  },
  async delete(id: string) {
    await (await db()).delete('drafts', id);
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
  /** First-visit guided tour already shown (or skipped). */
  tourSeen: () => kvGet<boolean>('tourSeen', false),
  setTourSeen: () => kvSet('tourSeen', true),
};
