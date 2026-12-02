import { createRoom, newId } from '../src/model/room';
import type { FurnitureInstance, RoomData, Rotation } from '../src/model/types';

/**
 * Complex test room (spec §19): interleaved large furniture in every rotation,
 * multi-level stacking, both walls decorated, mixed footprint sizes.
 */
export function complexRoom(): RoomData {
  const room = createRoom('複雜測試房間', 10, 8);
  const items: FurnitureInstance[] = [];
  const f = (id: string, x: number, y: number, rotation: Rotation = 0): FurnitureInstance => {
    const i: FurnitureInstance = { instanceId: newId('fi'), furnitureId: id, rotation, position: { x, y, z: 0 } };
    items.push(i);
    return i;
  };
  const on = (parent: FurnitureInstance, id: string, lx: number, ly: number, surfaceId = 'top', rotation: Rotation = 0) => {
    const i: FurnitureInstance = { instanceId: newId('fi'), furnitureId: id, rotation, position: { x: 0, y: 0, z: 0 }, parentInstanceId: parent.instanceId, surfaceId, localPosition: { x: lx, y: ly } };
    items.push(i);
    return i;
  };
  const w = (id: string, side: 'left' | 'right', along: number, z: number) => {
    const i: FurnitureInstance = { instanceId: newId('fi'), furnitureId: id, rotation: side === 'right' ? 0 : 1, position: side === 'right' ? { x: along, y: 0, z } : { x: 0, y: along, z } };
    items.push(i);
    return i;
  };
  // interleaved L shapes: bookcase rotated next to a sofa, double bed between tall things
  f('mfr-bookcase', 0, 0, 1);
  f('mfr-loveseat', 1, 0, 0);
  f('mfr-wardrobe', 3, 0, 0);
  f('mfr-double-bed', 5, 0, 0);
  f('mfr-bookcase', 7, 0, 0);
  f('mfr-big-plant', 9, 0);
  f('mfr-loveseat', 1, 1, 2);
  f('mfr-armchair', 3, 1, 3);
  f('mfr-floor-lamp', 4.25, 1.25);
  const t = f('mfr-long-table', 2, 3, 1);
  const books = on(t, 'mfr-book-stack', 0.4, 0.5);
  on(books, 'mfr-coffee-cup', 0.1875, 0.1875);
  on(t, 'mfr-strawberry-cake', 1.0, 0.5);
  on(t, 'mfr-kettle', 1.6, 0.5, 'top', 1);
  f('mfr-dining-chair', 1, 3, 1);
  f('mfr-dining-chair', 1, 4, 1);
  f('mfr-dining-chair', 3, 3, 3);
  f('mfr-dining-chair', 3, 4, 3);
  f('mfr-rug', 5, 3, 0);
  f('mfr-round-table', 6, 4);
  f('mfr-armchair', 5, 4, 1);
  f('mfr-armchair', 7, 4, 3);
  const cab = f('mfr-low-cabinet', 8, 3, 3);
  on(cab, 'mfr-retro-tv', 1.0, 0.45);
  f('mfr-desk', 0, 6, 1);
  f('mfr-bed', 2, 6, 1);
  f('mfr-trash-can', 4.5, 7.5);
  f('mfr-small-plant', 5, 7);
  w('mfr-window', 'right', 2, 0.95);
  w('mfr-painting', 'right', 5.5, 1.6);
  w('mfr-wall-clock', 'right', 8, 2.3);
  const shelf = w('mfr-wall-shelf', 'left', 3, 1.5);
  on(shelf, 'mfr-photo-frame', 0.3, 0.21);
  on(shelf, 'mfr-vase', 0.72, 0.21);
  w('mfr-wall-lamp', 'left', 4.5, 1.6);
  w('mfr-window', 'left', 5.5, 1.1);
  room.furnitureInstances = items;
  return room;
}
