/**
 * Central engine constants. Every projection / snapping number lives here.
 * Changing these re-scales the whole world consistently (art is generated
 * from the same numbers, see src/art/iso3d.ts).
 */
export const ENGINE = {
  /** Width of one floor tile diamond in world pixels (2:1 dimetric). */
  tileW: 96,
  /** Height of one floor tile diamond in world pixels. */
  tileH: 48,
  /** World pixels per 1.0 height unit (1 unit == 1 tile edge, roughly 1 m). */
  zPx: 48,
  /** Default wall height in height units. */
  wallHeight: 3.1,
  /** Visual wall thickness (units) used for the wall cap. */
  wallThickness: 0.16,
  /** Visible floor slab thickness (units) at the room's front edges. */
  slabThickness: 0.28,
  /** Snap step for footprints that are not whole tiles (small items). */
  subGrid: 0.125,
  /** Snap step for wall item elevation. */
  wallZSnap: 0.125,
  /** Texture rasterisation resolution for furniture sprites on screen. */
  spriteResolution: 2,
  /** Camera limits. */
  minZoom: 0.35,
  maxZoom: 3,
  /** Room size limits (tiles). */
  minRoomSize: 3,
  maxRoomSize: 24,
} as const;

export const HALF_W = ENGINE.tileW / 2;
export const HALF_H = ENGINE.tileH / 2;
export const EPS = 1e-6;
