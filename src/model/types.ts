/**
 * Persistent data model. Definitions, instances, rooms and assets are separate:
 *  - FurnitureDefinition: what a piece of furniture *is* (shared, reusable).
 *  - FurnitureInstance: one placed copy inside one room.
 *  - RoomData: a self-contained room (no global scene dependency).
 * Every persisted record carries a stable id and schemaVersion.
 */

export const SCHEMA_VERSION = 1;

export type Rotation = 0 | 1 | 2 | 3;

export type CategoryId =
  | 'table'
  | 'sofa'
  | 'bed'
  | 'storage'
  | 'plant'
  | 'light'
  | 'food'
  | 'appliance'
  | 'small'
  | 'wall'
  | 'rug';

/** floor: stands on the floor; wall: hangs on a back wall; rug: flat floor decoration. */
export type PlacementType = 'floor' | 'wall' | 'rug';

/** solid: blocks other solids; rug: only collides with rugs; none: never collides. */
export type CollisionType = 'solid' | 'rug' | 'none';

/** Axis aligned rect in a definition's local, un-rotated footprint frame (tiles, origin = footprint min corner). */
export interface LocalRect { x0: number; y0: number; x1: number; y1: number }

export interface SurfaceDef {
  id: string;
  /** Usable area of the surface (local frame, rotation 0). */
  rect: LocalRect;
  /** Height of the surface above the furniture's base (height units). */
  z: number;
  /** stackTags accepted by this surface. */
  accepts: string[];
}

/** Procedural (built-in SVG) art or user supplied images. */
export type ArtSource =
  | { kind: 'procedural'; model: string }
  | {
      kind: 'image';
      /** Per rotation views. A view may mirror another one when the definition allows it. */
      views: Partial<Record<Rotation, ImageView>>;
    };

export interface ImageView {
  assetId?: string;
  /** Reuse another rotation's image, mirrored horizontally. */
  mirrorOf?: Rotation;
  /** Image pixel that sits on the footprint centre at floor level. */
  anchor: { x: number; y: number };
  /** Image px -> world px. */
  scale: number;
}

export interface VariantDef {
  id: string;
  /** Representative colour for the swatch button. */
  swatch: string;
  /** Free-form parameters consumed by the art source (colours for procedural models). */
  params: Record<string, string>;
}

export interface FurnitureDefinition {
  id: string;
  schemaVersion: number;
  name: string;
  category: CategoryId;
  collectionId: string;
  tags: string[];
  description?: string;
  art: ArtSource;
  /** Footprint at rotation 0 in tiles: w along x, d along y. Wall items: w along the wall, d = protrusion. */
  footprint: { w: number; d: number };
  /** Height in height units (wall items: vertical size). */
  height: number;
  availableRotations: Rotation[];
  placementType: PlacementType;
  collisionType: CollisionType;
  /** Tags used to match surfaces. Empty => cannot be stacked on other furniture. */
  stackTags: string[];
  surfaces: SurfaceDef[];
  variants: VariantDef[];
  /** Default elevation for wall items. */
  wallElevation?: number;
  /** Reserved for LEVEL 3 / 4. */
  animation?: null;
  interactionPoints?: [];
  createdAt: number;
  updatedAt: number;
}

export interface FurnitureInstance {
  instanceId: string;
  furnitureId: string;
  variant?: string;
  /**
   * Floor / rug / wall items: absolute rotation.
   * Stacked items: rotation relative to the parent.
   */
  rotation: Rotation;
  /**
   * Floor / rug items: footprint min corner (z = 0).
   * Wall items: footprint min corner, z = bottom elevation.
   * Stacked items: ignored (derived from the parent), kept for readability.
   */
  position: { x: number; y: number; z: number };
  parentInstanceId?: string;
  surfaceId?: string;
  /** Stacked items: child footprint centre in the parent's local un-rotated frame. */
  localPosition?: { x: number; y: number };
  customState?: Record<string, unknown>;
}

export interface WallSideData {
  wallpaper: string;
  visible: boolean;
}

export interface RoomData {
  id: string;
  schemaVersion: number;
  name: string;
  size: { w: number; d: number };
  floorData: { tiles: string[] };
  wallData: { left: WallSideData; right: WallSideData; height: number };
  furnitureInstances: FurnitureInstance[];
  environmentSettings: { background: string };
  /** Asset id of the cover image (stored in IndexedDB). */
  thumbnail?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CollectionDef {
  id: string;
  name: string;
  /** Swatch colour used as the series badge. */
  color: string;
  builtIn: boolean;
}

/** Floor / wallpaper materials are flat square patterns projected by the renderer. */
export interface MaterialDef {
  id: string;
  kind: 'floor' | 'wallpaper';
  name: string;
  swatch: string;
}
