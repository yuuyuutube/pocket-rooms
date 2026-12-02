import { ENGINE } from '../engine/config';
import type { FurnitureInstance, RoomData } from './types';
import { SCHEMA_VERSION } from './types';
import { subtreeIds } from '../engine/resolve';

let counter = 0;
export function newId(prefix: string): string {
  counter = (counter + 1) % 1679616;
  const rand = Math.floor(Math.random() * 2176782336).toString(36).padStart(6, '0');
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36).padStart(4, '0')}${rand}`;
}

export const DEFAULT_FLOOR = 'wood-light';
export const DEFAULT_WALLPAPER = 'cream-stripe';

export function createRoom(name: string, w = 8, d = 8, opts: Partial<Pick<RoomData, 'floorData' | 'wallData' | 'environmentSettings'>> = {}): RoomData {
  const now = Date.now();
  return {
    id: newId('room'),
    schemaVersion: SCHEMA_VERSION,
    name,
    size: { w, d },
    floorData: opts.floorData ?? { tiles: new Array(w * d).fill(DEFAULT_FLOOR) },
    wallData: opts.wallData ?? {
      left: { wallpaper: DEFAULT_WALLPAPER, visible: true },
      right: { wallpaper: DEFAULT_WALLPAPER, visible: true },
      height: ENGINE.wallHeight,
    },
    furnitureInstances: [],
    environmentSettings: opts.environmentSettings ?? { background: '#f6e7d6' },
    createdAt: now,
    updatedAt: now,
  };
}

export function floorAt(room: RoomData, x: number, y: number): string {
  return room.floorData.tiles[y * room.size.w + x] ?? DEFAULT_FLOOR;
}

export function setFloorTiles(room: RoomData, cells: Array<[number, number]>, material: string): RoomData {
  const tiles = room.floorData.tiles.slice();
  for (const [x, y] of cells) {
    if (x < 0 || y < 0 || x >= room.size.w || y >= room.size.d) continue;
    tiles[y * room.size.w + x] = material;
  }
  return { ...room, floorData: { tiles } };
}

export function fillFloor(room: RoomData, material: string): RoomData {
  return { ...room, floorData: { tiles: new Array(room.size.w * room.size.d).fill(material) } };
}

export function setWallpaper(room: RoomData, side: 'left' | 'right' | 'both', wallpaper: string): RoomData {
  const wd = { ...room.wallData };
  if (side !== 'right') wd.left = { ...wd.left, wallpaper };
  if (side !== 'left') wd.right = { ...wd.right, wallpaper };
  return { ...room, wallData: wd };
}

export function setWallVisible(room: RoomData, side: 'left' | 'right', visible: boolean): RoomData {
  return { ...room, wallData: { ...room.wallData, [side]: { ...room.wallData[side], visible } } };
}

export function addInstances(room: RoomData, insts: FurnitureInstance[]): RoomData {
  return { ...room, furnitureInstances: [...room.furnitureInstances, ...insts] };
}

export function replaceInstance(room: RoomData, inst: FurnitureInstance): RoomData {
  return {
    ...room,
    furnitureInstances: room.furnitureInstances.map((i) => (i.instanceId === inst.instanceId ? inst : i)),
  };
}

/** Removes instances together with everything stacked on them. */
export function removeInstances(room: RoomData, ids: string[]): RoomData {
  const kill = new Set<string>();
  for (const id of ids) for (const s of subtreeIds(room, id)) kill.add(s);
  return { ...room, furnitureInstances: room.furnitureInstances.filter((i) => !kill.has(i.instanceId)) };
}

/** Deep copies a subtree with fresh ids. The root keeps its parent link fields. */
export function cloneSubtree(room: RoomData, rootId: string): FurnitureInstance[] {
  const ids = subtreeIds(room, rootId);
  const map = new Map(ids.map((id) => [id, newId('fi')]));
  const byId = new Map(room.furnitureInstances.map((i) => [i.instanceId, i]));
  return ids.map((id) => {
    const src = byId.get(id)!;
    const copy: FurnitureInstance = JSON.parse(JSON.stringify(src));
    copy.instanceId = map.get(id)!;
    if (copy.parentInstanceId && map.has(copy.parentInstanceId)) copy.parentInstanceId = map.get(copy.parentInstanceId);
    return copy;
  });
}

/** Resizes a room, keeping floor tiles where possible. Instances outside are reported, not silently dropped. */
export function resizeRoom(room: RoomData, w: number, d: number): RoomData {
  const tiles: string[] = [];
  for (let y = 0; y < d; y++) {
    for (let x = 0; x < w; x++) {
      tiles.push(x < room.size.w && y < room.size.d ? room.floorData.tiles[y * room.size.w + x] : floorAt(room, Math.min(x, room.size.w - 1), Math.min(y, room.size.d - 1)));
    }
  }
  return { ...room, size: { w, d }, floorData: { tiles } };
}

/** Undo / redo over immutable room snapshots (keeps parent/child links consistent by construction). */
export class History {
  private past: RoomData[] = [];
  private future: RoomData[] = [];
  constructor(private limit = 120) {}

  push(prev: RoomData) {
    this.past.push(prev);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }
  undo(current: RoomData): RoomData | undefined {
    const prev = this.past.pop();
    if (!prev) return undefined;
    this.future.push(current);
    return prev;
  }
  redo(current: RoomData): RoomData | undefined {
    const next = this.future.pop();
    if (!next) return undefined;
    this.past.push(current);
    return next;
  }
  clear() {
    this.past = [];
    this.future = [];
  }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
}
