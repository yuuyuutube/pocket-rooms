/**
 * Legacy data samples: records exactly as older versions wrote them (or as damaged storage
 * may hold them). Migration and backup tests write these RAW into a test database; never
 * edit them to match the current schema — add a new sample instead (docs/DATA_MIGRATION.md).
 */

/** STAGE 1 era room: no schemaVersion, no wall height, no environment, a dangling parent. */
export const ROOM_STAGE1 = {
  id: 'room_legacy_s1',
  name: '舊房間',
  size: { w: 6, d: 6 },
  floorData: { tiles: ['wood-light'] },
  wallData: { left: { wallpaper: 'cream-stripe' }, right: { wallpaper: 'cream-stripe', visible: false } },
  furnitureInstances: [
    { instanceId: 'i1', furnitureId: 'mfr-round-table', rotation: 0, position: { x: 1, y: 1, z: 0 } },
    { instanceId: 'i2', furnitureId: 'mfr-vase', rotation: 1, position: { x: 1, y: 1, z: 0 }, parentInstanceId: 'i1', surfaceId: 'top', localPosition: { x: 0.5, y: 0.5 } },
    { instanceId: 'i3', furnitureId: 'mfr-desk-lamp', rotation: 0, position: { x: 3, y: 3, z: 0 }, parentInstanceId: 'gone', surfaceId: 'top', localPosition: { x: 0.5, y: 0.5 } },
    { instanceId: 'i1', furnitureId: 'mfr-bed', rotation: 0, position: { x: 4, y: 4, z: 0 } },
  ],
  oldField: 'dropped on migration',
  createdAt: 1700000000000,
  updatedAt: 1700000000000,
};

/** STAGE 2 room (schema 1) with a cover asset and a floating plate. */
export const ROOM_STAGE2 = {
  id: 'room_legacy_s2',
  schemaVersion: 1,
  name: '懸空小屋',
  size: { w: 8, d: 8 },
  floorData: { tiles: Array.from({ length: 64 }, () => 'wood-light') },
  wallData: { left: { wallpaper: 'cream-stripe', visible: true }, right: { wallpaper: 'cream-stripe', visible: true }, height: 3 },
  furnitureInstances: [
    { instanceId: 'p1', furnitureId: 'bs-plate', rotation: 0, position: { x: 2, y: 2, z: 1.5 } },
    { instanceId: 'p2', furnitureId: 'user.legacy-chair', rotation: 0, position: { x: 2, y: 2, z: 1.5 }, parentInstanceId: 'p1', surfaceId: 'top', localPosition: { x: 0.5, y: 0.5 } },
  ],
  environmentSettings: { background: '#f6e7d6' },
  thumbnail: 'asset_cover_1',
  createdAt: 1710000000000,
  updatedAt: 1710000000000,
};

/** FURNITURE LAB definition written by schema 1 (no rotations list, no placement modes). */
export const FURNITURE_V1 = {
  id: 'user.legacy-chair',
  schemaVersion: 1,
  name: '舊椅子',
  category: 'sofa',
  collectionId: 'user',
  tags: [],
  art: { kind: 'image', views: { 0: { assetId: 'img-legacy0000000000000000000000000', anchor: { x: 8, y: 14 }, scale: 0.5 } } },
  footprint: { w: 1, d: 1 },
  height: 1,
  placementType: 'floor',
  stackTags: ['small'],
  surfaces: [],
  variants: [],
  createdAt: 1705000000000,
  updatedAt: 1705000000000,
};

export const COLLECTION_V1 = { id: 'user', name: '我的作品', color: '#c98b6b', builtIn: false };

export const DRAFT_V1 = { id: 'draft_old', kind: 'furniture', data: { ...FURNITURE_V1, id: 'draft.legacy' }, savedAt: 1706000000000 };

/** 1x1 PNG (valid header, real image). */
export const PNG_1PX = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
