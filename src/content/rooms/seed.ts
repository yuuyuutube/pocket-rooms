/**
 * First-launch rooms: a finished sample room, an empty room and the art/size
 * reference scene (docs/FURNITURE_ART_GUIDELINE.md points here).
 */
import { createRoom, newId } from '../../model/room';
import type { FurnitureInstance, RoomData, Rotation } from '../../model/types';

type Kids = Array<{ id: string; at: [number, number]; variant?: string; rot?: Rotation; surface?: string; kids?: Kids }>;

class Builder {
  items: FurnitureInstance[] = [];

  floor(id: string, x: number, y: number, rot: Rotation = 0, variant?: string, kids: Kids = [], surface = 'top') {
    const inst: FurnitureInstance = { instanceId: newId('fi'), furnitureId: id, rotation: rot, position: { x, y, z: 0 }, variant };
    this.items.push(inst);
    this.kids(inst, kids, surface);
    return inst;
  }

  /** Wall item: side 'right' (y = 0 wall) or 'left' (x = 0 wall); `along` = min corner along the wall. */
  wall(id: string, side: 'left' | 'right', along: number, z: number, variant?: string, kids: Kids = []) {
    const inst: FurnitureInstance = {
      instanceId: newId('fi'), furnitureId: id, rotation: side === 'right' ? 0 : 1, variant,
      position: side === 'right' ? { x: along, y: 0, z } : { x: 0, y: along, z },
    };
    this.items.push(inst);
    this.kids(inst, kids, 'top');
    return inst;
  }

  private kids(parent: FurnitureInstance, kids: Kids, surface: string) {
    for (const k of kids) {
      const inst: FurnitureInstance = {
        instanceId: newId('fi'), furnitureId: k.id, rotation: k.rot ?? 0, variant: k.variant,
        position: { x: 0, y: 0, z: 0 }, parentInstanceId: parent.instanceId, surfaceId: k.surface ?? surface,
        localPosition: { x: k.at[0], y: k.at[1] },
      };
      this.items.push(inst);
      if (k.kids) this.kids(inst, k.kids, 'top');
    }
  }
}

export function sampleRoom(): RoomData {
  const room = createRoom('我的房間', 8, 8);
  room.wallData.left.wallpaper = 'cream-stripe';
  room.wallData.right.wallpaper = 'cream-stripe';
  room.environmentSettings.background = '#f7e4d4';
  const b = new Builder();

  // right wall (y = 0): wardrobe, TV cabinet, lamp, desk
  b.floor('mfr-wardrobe', 0, 0, 0, 'cream', [{ id: 'mfr-alarm-clock', at: [1.45, 0.45], variant: 'red' }]);
  b.floor('mfr-low-cabinet', 2, 0, 0, 'oak-mint', [
    { id: 'mfr-retro-tv', at: [0.6, 0.42], variant: 'cream' },
    { id: 'mfr-vase', at: [1.55, 0.42], variant: 'sky' },
  ]);
  b.floor('mfr-floor-lamp', 4.25, 0.25, 0, 'cream');
  b.floor('mfr-desk', 5, 0, 0, 'walnut', [
    { id: 'mfr-laptop', at: [0.62, 0.5], variant: 'pink' },
    { id: 'mfr-book-stack', at: [1.12, 0.42] },
    { id: 'mfr-desk-lamp', at: [1.62, 0.36], variant: 'butter' },
  ]);
  b.floor('mfr-dining-chair', 5, 1, 2, 'oak-pink');
  b.floor('mfr-trash-can', 7.125, 1.25, 0, 'mint');
  b.floor('mfr-big-plant', 7, 0, 0, 'terracotta');

  // living corner along the left wall
  b.floor('mfr-rug', 1, 2, 1, 'rose');
  b.floor('mfr-loveseat', 0, 3, 1, 'coral', [
    { id: 'mfr-cushion', at: [0.55, 0.6], variant: 'butter', surface: 'seat' },
    { id: 'mfr-cushion', at: [1.45, 0.6], variant: 'mint', surface: 'seat' },
  ]);
  b.floor('mfr-floor-lamp', 0, 2.375, 0, 'pink');
  b.floor('mfr-round-table', 2, 3, 0, 'oak', [
    { id: 'mfr-book-stack', at: [0.3125, 0.3125] },
    { id: 'mfr-coffee-cup', at: [0.6875, 0.6875], variant: 'white' },
  ]);
  b.floor('mfr-armchair', 2, 2, 0, 'mustard', [{ id: 'mfr-plush-bear', at: [0.5, 0.6], variant: 'honey', surface: 'seat' }]);

  // bed nook
  b.floor('mfr-bed', 0, 6, 1, 'pink', [
    { id: 'mfr-plush-bear', at: [0.5, 0.48], variant: 'pink' },
    { id: 'mfr-cushion', at: [0.5, 1.35], variant: 'navy' },
  ]);
  b.floor('mfr-small-plant', 2.125, 6.25, 0, 'white');
  b.floor('mfr-big-plant', 0, 7, 0, 'white');

  // dining
  b.floor('mfr-long-table', 5, 4, 0, 'oak', [
    { id: 'mfr-strawberry-cake', at: [0.4, 0.5] },
    { id: 'mfr-coffee-cup', at: [0.88, 0.32], variant: 'pink' },
    { id: 'mfr-pudding', at: [1.2, 0.7], variant: 'custard' },
    { id: 'mfr-kettle', at: [1.62, 0.42], variant: 'red' },
  ]);
  b.floor('mfr-dining-chair', 5, 3, 0, 'oak-mint');
  b.floor('mfr-dining-chair', 6, 3, 0, 'oak-pink');

  // walls
  b.wall('mfr-wall-clock', 'right', 0.75, 2.4, 'wood');
  b.wall('mfr-painting', 'right', 2.5, 1.62, 'meadow');
  b.wall('mfr-window', 'right', 5.5, 0.85, 'pink');
  b.wall('mfr-window', 'left', 3.5, 1.0, 'pink');
  b.wall('mfr-wall-lamp', 'left', 5.0, 1.55, 'butter');
  b.wall('mfr-wall-shelf', 'left', 6, 1.45, 'oak', [
    { id: 'mfr-photo-frame', at: [0.26, 0.21], variant: 'pink' },
    { id: 'mfr-small-plant', at: [0.72, 0.21], variant: 'sky' },
  ]);
  room.furnitureInstances = b.items;
  return room;
}

export function emptyRoom(): RoomData {
  const room = createRoom('空房間', 8, 8);
  room.wallData.left.wallpaper = 'mint-stripe';
  room.wallData.right.wallpaper = 'mint-stripe';
  room.environmentSettings.background = '#e6f1ec';
  return room;
}

/** Art reference scene: sizes, heights, rotations, stacking and wall items side by side. */
export function referenceRoom(): RoomData {
  const room = createRoom('尺寸參考', 8, 6);
  room.floorData.tiles = room.floorData.tiles.map((_, i) => ((i % 8) + Math.floor(i / 8)) % 2 ? 'tile-white' : 'carpet');
  room.wallData.left.wallpaper = 'sky-gingham';
  room.wallData.right.wallpaper = 'sky-gingham';
  room.environmentSettings.background = '#e9eef6';
  const b = new Builder();
  // 1x1 in four rotations
  b.floor('mfr-dining-chair', 0, 0, 0);
  b.floor('mfr-dining-chair', 1, 0, 1);
  b.floor('mfr-dining-chair', 2, 0, 2);
  b.floor('mfr-dining-chair', 3, 0, 3);
  // 2x1, 2x2, tall vs. short
  b.floor('mfr-loveseat', 4, 0, 0, 'mint');
  b.floor('mfr-bookcase', 6, 0, 0, 'walnut', [{ id: 'mfr-vase', at: [1.0, 0.4] }]);
  b.floor('mfr-double-bed', 0, 2, 0, 'sky', [{ id: 'mfr-cushion', at: [0.6, 0.5], variant: 'pink' }, { id: 'mfr-plush-bear', at: [1.4, 0.5], variant: 'cream' }]);
  b.floor('mfr-long-table', 3, 2, 1, 'walnut', [
    { id: 'mfr-coffee-cup', at: [0.5, 0.3] },
    { id: 'mfr-strawberry-cake', at: [1.0, 0.5] },
    { id: 'mfr-book', at: [1.5, 0.5], kids: [{ id: 'mfr-coffee-cup', at: [0.1875, 0.1875], variant: 'mint' }] },
  ]);
  b.floor('mfr-low-cabinet', 5, 2, 0, 'white-pink', [{ id: 'mfr-radio', at: [0.5, 0.4] }, { id: 'mfr-retro-tv', at: [1.45, 0.45], variant: 'mint' }]);
  b.floor('mfr-big-plant', 7, 4, 0, 'navy');
  b.floor('mfr-floor-lamp', 6.25, 4.25, 0, 'mint');
  b.floor('mfr-round-table', 4, 4, 0, 'mint', [{ id: 'mfr-pudding', at: [0.5, 0.5] }]);
  b.floor('mfr-rug', 0, 4, 0, 'sky');
  b.floor('mfr-armchair', 1, 4, 0, 'sky');
  b.wall('mfr-window', 'right', 1, 1.0, 'mint');
  b.wall('mfr-painting', 'right', 2.5, 1.4, 'sunset');
  b.wall('mfr-wall-clock', 'right', 6.75, 2.3, 'pink');
  b.wall('mfr-wall-shelf', 'left', 0.25, 1.4, 'walnut', [{ id: 'mfr-book-stack', at: [0.3, 0.21] }, { id: 'mfr-coffee-cup', at: [0.72, 0.21], variant: 'pink' }]);
  b.wall('mfr-painting', 'left', 1.75, 1.4, 'night');
  b.wall('mfr-wall-lamp', 'left', 3.2, 1.6, 'mint');
  room.furnitureInstances = b.items;
  return room;
}

export function seedRooms(): RoomData[] {
  const now = Date.now();
  return [sampleRoom(), emptyRoom(), referenceRoom()].map((r, i) => ({ ...r, createdAt: now + i, updatedAt: now + i }));
}
