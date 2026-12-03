/**
 * Which rooms use which furniture (STAGE 4.2). A plain reference index built from the rooms'
 * own furniture instances: no tracking, nothing stored. Snapshots are counted apart so they
 * never look like rooms, but still show up when deciding whether a definition is safe to remove.
 */
import type { RoomData } from '../model/types';

export interface RoomUse { roomId: string; name: string; count: number }
export interface FurnitureUse { rooms: RoomUse[]; total: number; snapshots: number }

export type UsageIndex = Map<string, FurnitureUse>;

/**
 * @param rooms saved rooms and snapshots; when the open room is newer than its save, pass it
 *              in place of the saved copy.
 */
export function buildUsageIndex(rooms: readonly RoomData[]): UsageIndex {
  const index: UsageIndex = new Map();
  const entry = (id: string) => {
    let e = index.get(id);
    if (!e) index.set(id, (e = { rooms: [], total: 0, snapshots: 0 }));
    return e;
  };
  for (const r of rooms) {
    const counts = new Map<string, number>();
    for (const i of r.furnitureInstances) counts.set(i.furnitureId, (counts.get(i.furnitureId) ?? 0) + 1);
    for (const [id, n] of counts) {
      const e = entry(id);
      if (r.snapshot) { e.snapshots += 1; continue; }
      e.rooms.push({ roomId: r.id, name: r.name, count: n });
      e.total += n;
    }
  }
  for (const e of index.values()) e.rooms.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-Hant'));
  return index;
}

/** The room that uses the most furniture of a series (default demo room). */
export function busiestRoom(index: UsageIndex, ids: readonly string[]): string | undefined {
  const per = new Map<string, number>();
  for (const id of ids) for (const r of index.get(id)?.rooms ?? []) per.set(r.roomId, (per.get(r.roomId) ?? 0) + r.count);
  let best: string | undefined;
  let n = 0;
  for (const [id, c] of per) if (c > n) { best = id; n = c; }
  return best;
}
