/**
 * First-launch rooms: a finished sample room, an empty room and the art/size
 * reference scene (docs/FURNITURE_ART_GUIDELINE.md points here).
 */
import { createRoom, newId } from '../../model/room';
import type { FurnitureInstance, RoomData, Rotation } from '../../model/types';

export type Kids = Array<{ id: string; at: [number, number]; variant?: string; rot?: Rotation; surface?: string; kids?: Kids }>;

export class RoomBuilder {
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

  /** Spatial item (blocks): footprint min corner at any height. */
  block(id: string, x: number, y: number, z: number, variant?: string, rot: Rotation = 0, kids: Kids = []) {
    const inst: FurnitureInstance = { instanceId: newId('fi'), furnitureId: id, rotation: rot, position: { x, y, z }, variant };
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
  const b = new RoomBuilder();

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
  const b = new RoomBuilder();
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

/**
 * Free spatial building showcase: floating plate stairs, a duplex mezzanine with furniture
 * above and below, a sky corridor between two towers, a floating island and an illusion
 * figure whose two ends overlap on screen but never touch in 3D.
 */
export function skyLabRoom(): RoomData {
  const room = createRoom('空中積木實驗室', 10, 10);
  room.wallData.left.wallpaper = 'sky-gingham';
  room.wallData.right.wallpaper = 'sky-gingham';
  room.environmentSettings.background = '#dcebf6';
  const b = new RoomBuilder();

  // duplex: four big plates at z = 2 on three pillars, furniture underneath and on top
  b.block('blk-pillar', 3, 0, 0, 'milk');
  b.block('blk-pillar', 0, 3, 0, 'milk');
  b.block('blk-pillar', 3, 3, 0, 'milk');
  b.floor('mfr-loveseat', 1, 1, 0, 'mint');
  b.floor('mfr-floor-lamp', 0.25, 0.25, 0, 'cream');
  b.floor('mfr-round-table', 1, 2, 0, 'mint', [{ id: 'mfr-coffee-cup', at: [0.5, 0.5], variant: 'pink' }]);
  b.block('blk-big-plate', 0, 0, 2, 'maple', 0, [{ id: 'mfr-armchair', at: [1, 1], variant: 'sky' }]);
  b.block('blk-big-plate', 2, 0, 2, 'maple', 0, [{ id: 'mfr-big-plant', at: [1, 1], variant: 'navy' }]);
  b.block('blk-big-plate', 0, 2, 2, 'maple', 0, [
    { id: 'mfr-round-table', at: [1, 1], variant: 'mint', kids: [{ id: 'mfr-pudding', at: [0.5, 0.5] }] },
  ]);
  b.block('blk-big-plate', 2, 2, 2, 'glass-sky');

  // floating plate stairs up to the mezzanine (rise 3/8 per step)
  const steps: Array<[number, string]> = [[8, 'butter'], [7, 'coral'], [6, 'clear'], [5, 'peach'], [4, 'lilac']];
  steps.forEach(([x, v], i) => b.block('blk-plate', x, 1, 0.375 * (i + 1), v));

  // two towers capped with plates, joined by a translucent sky corridor
  for (const x of [4, 9]) {
    for (let z = 0; z < 3; z++) b.block('blk-cube', x, 8, z, z % 2 ? 'sky' : 'milk');
    b.block('blk-plate', x, 8, 3, 'butter');
  }
  b.block('blk-long-plate', 5, 8, 3, 'glass-sky');
  b.block('blk-long-plate', 7, 8, 3, 'glass-mint');
  b.floor('mfr-big-plant', 6, 8, 0, 'navy'); // usable space under the corridor

  // floating island with a small garden
  b.block('blk-big-plate', 1, 7, 3.5, 'mint', 0, [
    { id: 'mfr-small-plant', at: [0.5, 0.5], variant: 'sky' },
    { id: 'mfr-small-plant', at: [1.5, 1.2] },
  ]);
  b.block('blk-half', 1, 7, 2.5, 'glass-mint');
  b.block('blk-cube', 2, 8, 1.25, 'clear');

  // illusion figure: (x, y, z) and (x+1, y+1, z+1) share a screen position, so the last cube
  // closes the loop on screen while staying three cubes away in 3D
  for (let x = 5; x <= 8; x++) b.block('blk-cube', x, 3, 0, 'coral');
  for (let y = 4; y <= 6; y++) b.block('blk-cube', 8, y, 0, 'butter');
  for (let z = 1; z <= 3; z++) b.block('blk-cube', 8, 6, z, 'sky');
  b.block('blk-cube', 7, 6, 3, 'sky');
  b.block('blk-plate', 5, 4, 0, 'lilac');

  room.furnitureInstances = b.items;
  return room;
}

export function seedRooms(): RoomData[] {
  const now = Date.now();
  return [sampleRoom(), emptyRoom(), referenceRoom(), skyLabRoom()].map((r, i) => ({ ...r, createdAt: now + i, updatedAt: now + i }));
}

/** Optional template. Creating it adds a separate room and preserves all existing rooms. */
export function christmasRoom(): RoomData {
  const room = createRoom('暖木聖誕小屋', 8, 7);
  room.environmentSettings = { background: '#cbdfe4', exterior: 'snow-pines' };
  room.floorData.tiles.fill('wood-dark');
  const b = new RoomBuilder();
  b.floor('xmas-fireplace', 2.5, 0, 0, 'cream', [
    { id: 'xmas-snow-globe', at: [0.45, 0.4], variant: 'berry' },
    { id: 'xmas-long-gift', at: [1.25, 0.4], variant: 'champagne' },
  ]);
  b.wall('xmas-wreath', 'right', 3, 2);
  b.wall('xmas-snow-window', 'left', 0.5, 1.05, 'berry');
  b.floor('xmas-tree', 5.75, 0.25, 0, 'classic');
  b.floor('xmas-gift', 6.25, 2.5, 0, 'classic', [
    { id: 'xmas-gift', at: [0.375, 0.375], variant: 'champagne' },
  ]);
  b.floor('xmas-long-gift', 5.1, 2.65, 1, 'snow');
  b.floor('xmas-rug', 1, 2.1, 0, 'cream');
  b.floor('xmas-sofa', 0, 2, 1, 'berry');
  b.floor('xmas-cookie-table', 2, 3, 1, 'ginger', [
    { id: 'xmas-cocoa', at: [0.45, 0.45], variant: 'berry' },
    { id: 'xmas-tree-cake', at: [1.25, 0.45], variant: 'matcha' },
  ]);
  b.floor('xmas-reindeer', 1, 4.5, 0, 'caramel');
  room.furnitureInstances = b.items;
  return room;
}

/** Rooms added after the first release; existing players receive each one once. */
export const LATER_SEEDS: Array<{ level: number; make: () => RoomData }> = [{ level: 2, make: skyLabRoom }];
