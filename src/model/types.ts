/**
 * Persistent data model. Definitions, instances, rooms and assets are separate:
 *  - FurnitureDefinition: what a piece of furniture *is* (shared, reusable).
 *  - FurnitureInstance: one placed copy inside one room.
 *  - RoomData: a self-contained room (no global scene dependency).
 * Every persisted record carries a stable id and schemaVersion.
 */

export const SCHEMA_VERSION = 1;

/**
 * Furniture definition schema version. Version 2 (STAGE 3, FURNITURE LAB) only adds optional
 * fields, so every version-1 definition is a valid version-2 definition as is.
 * Readers accept any version <= FURNITURE_SCHEMA_VERSION and reject newer ones explicitly.
 */
export const FURNITURE_SCHEMA_VERSION = 2;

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
  | 'rug'
  | 'block';

/** floor: stands on the floor; wall: hangs on a back wall; rug: flat floor decoration. */
export type PlacementType = 'floor' | 'wall' | 'rug';

/**
 * How a definition may be positioned (see docs/ROOM_ENGINE.md):
 *  - ground: stands on the room floor (z = 0)
 *  - surface: stands on another item's surface (parented, moves with it)
 *  - wall: hangs on a back wall
 *  - spatial: free 3D position, any z inside the build volume, never parented
 * When `placementModes` is absent it is derived from `placementType` and `stackTags`.
 */
export type PlacementMode = 'ground' | 'surface' | 'wall' | 'spatial';

/** solid: blocks other solids; rug: only collides with rugs; none: never collides. */
export type CollisionType = 'solid' | 'rug' | 'none';

/** Axis aligned rect in a definition's local, un-rotated footprint frame (tiles, origin = footprint min corner). */
export interface LocalRect { x0: number; y0: number; x1: number; y1: number }

/** Axis aligned box in a definition's local, un-rotated frame (x, y: tiles from the footprint min corner; z: height above the base). */
export interface LocalBox { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }

export interface SurfaceDef {
  id: string;
  /** Display name in the lab (falls back to the id). */
  name?: string;
  /**
   * items (default): accepts small items whose stackTags match `accepts`.
   * ground: behaves like a piece of floor, accepts any floor furniture (not rugs, not spatial items).
   */
  kind?: 'items' | 'ground';
  /** Usable area of the surface (local frame, rotation 0). */
  rect: LocalRect;
  /** Height of the surface above the furniture's base (height units). */
  z: number;
  /** stackTags accepted by this surface. */
  accepts: string[];
  /** false: nothing new can be placed here (items already on it stay). Default true. */
  enabled?: boolean;
}

/**
 * Procedural (built-in SVG) art, user supplied images, or a building part whose art is
 * generated from the definition's own footprint and height (visual = collision = surface).
 */
export type ArtSource =
  | { kind: 'procedural'; model: string }
  | { kind: 'part' }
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
  /** How the stored image was made from the untouched upload (lets the lab re-edit losslessly). */
  source?: ImageRecipe;
}

/**
 * Non-destructive image processing recipe. The original upload is kept as its own asset;
 * `assetId` of the view is the processed result. Order: key colour -> flip -> crop -> pad.
 */
export interface ImageRecipe {
  original: string;
  /** Original size in px. */
  w: number;
  h: number;
  /** Removes pixels close to one colour (simple backgrounds). */
  key?: { color: string; tolerance: number };
  flipX?: boolean;
  /** Crop rect in original px (after flip). */
  crop?: { x: number; y: number; w: number; h: number };
  /** Transparent padding added around the crop (px). */
  pad?: number;
}

export interface VariantDef {
  id: string;
  /** Display name (falls back to the id). */
  name?: string;
  /** Representative colour for the swatch button. */
  swatch: string;
  /** Free-form parameters consumed by the art source (colours for procedural models). */
  params: Record<string, string>;
  /**
   * Image furniture: this variant's own drawings per rotation (fallback: the definition's views).
   * Footprint, collision and surfaces are always shared by every variant.
   */
  views?: Partial<Record<Rotation, ImageView>>;
}

/** What a piece of furniture can do. Abilities combine freely; absent = decorative only. */
export type FurnitureAbility = 'decorative' | 'animated' | 'interactive' | 'functional';

/**
 * Reserved (STAGE 5.2): binds a definition to a function of the trusted built-in registry.
 * Pure data: imported definitions can only name registry functions and pass plain values,
 * never code. Nothing in STAGE 3 executes these.
 */
export interface FurnitureFunctionBinding {
  /** Registry id, e.g. "room.bgm". */
  functionId: string;
  params?: Record<string, string | number | boolean>;
  /** View-mode trigger. Edit mode always selects instead of triggering. */
  trigger?: 'tap' | 'place' | 'always';
  /** Where the function state lives. */
  scope?: 'instance' | 'room' | 'world';
  /** What happens to the effect when the furniture is removed. */
  onRemove?: 'stop' | 'keep';
}

/**
 * Usage limit. Absent limits = unlimited.
 *  - furniture: per instance of this definition
 *  - room / world: copies of this definition in one room / in all rooms
 *  - functionType: items sharing `functionId` in one room (e.g. one BGM source active)
 */
export interface UsageLimit {
  scope: 'furniture' | 'room' | 'world' | 'functionType';
  max: number;
  functionId?: string;
}

/** "Only one may be placed" (placement) is different from "only one may be on" (activation). */
export interface FurnitureLimits {
  placement?: UsageLimit[];
  activation?: UsageLimit[];
}

/** Shared sprite frames. Motion changes paint only, never placement or collision. */
export interface FurnitureAnimation { frames: number; fps: number }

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
  /** Allowed placement modes (derived when absent, see PlacementMode). */
  placementModes?: PlacementMode[];
  /** Collision volumes (local frame). Default: one box of footprint x height. Kept separate from the art. */
  collisionVolumes?: LocalBox[];
  /**
   * Reserved for characters (not used by the editor yet). Surfaces a character may stand on,
   * distinct from `surfaces`, which are where furniture may be placed.
   */
  walkableSurfaces?: WalkableSurfaceDef[];
  /** Reserved for characters: can be stood on / jumped onto. */
  standable?: boolean;
  jumpable?: boolean;
  animation?: FurnitureAnimation | null;
  interactionPoints?: [];
  /** Contact shadow under floor furniture (default true). */
  shadow?: boolean;
  /** Hidden from the inventory; rooms that use it keep working. */
  archived?: boolean;
  /** Free credits for user made furniture. */
  creator?: string;
  source?: string;
  /** Reserved: environment / material tags (future weather, sound, search). */
  environmentTags?: string[];
  materialTags?: string[];
  /** Reserved (STAGE 5.2): functional furniture. Never executed in STAGE 3. */
  abilities?: FurnitureAbility[];
  functions?: FurnitureFunctionBinding[];
  limits?: FurnitureLimits;
  createdAt: number;
  updatedAt: number;
}

export interface WalkableSurfaceDef {
  id: string;
  rect: LocalRect;
  /** Standing height above the item's base. */
  z: number;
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
   * Spatial items: footprint min corner, z = bottom of the collision volume (any height).
   * Stacked items: ignored (derived from the parent), kept for readability.
   */
  position: { x: number; y: number; z: number };
  parentInstanceId?: string;
  surfaceId?: string;
  /** Stacked items: child footprint centre in the parent's local un-rotated frame. */
  localPosition?: { x: number; y: number };
  customState?: Record<string, unknown>;
  /** STAGE 4.4: items grouped by the player select together. Absent = not grouped. */
  groupId?: string;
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
  environmentSettings: { background: string; exterior?: string };
  /** Reserved (STAGE 5.2): room level function state, e.g. the active BGM source. */
  functionState?: Record<string, unknown>;
  /** Asset id of the cover image (stored in IndexedDB). */
  thumbnail?: string;
  createdAt: number;
  updatedAt: number;

  // ---- MY WORLD (STAGE 4.1); all optional, old rooms simply lack them
  /** Room category id (see data/roomCategories.ts). Missing or unknown = uncategorised. */
  categoryId?: string;
  tags?: string[];
  favorite?: boolean;
  /** Hidden from the room list (kept, restorable). */
  archived?: boolean;
  /** Last camera: world point at the viewport centre and zoom. */
  camera?: RoomCamera;
  lastOpenedAt?: number;
  /** Where the room came from (duplicate, template, import, snapshot). Informational only. */
  origin?: RoomOrigin;
  /** Set on snapshot records: they live in the rooms store but never show as rooms. */
  snapshot?: { of: string; at: number; label?: string };
}

/** World point at the viewport centre, and zoom relative to "fit the whole room" (1 = fit). */
export interface RoomCamera { x: number; y: number; zoom: number }

export interface RoomOrigin {
  kind: 'duplicate' | 'template' | 'import' | 'snapshot' | 'pack';
  /** Source room id (duplicate / snapshot) or template / pack id. */
  from?: string;
  /** Source name at the time of copying (the source may be renamed or deleted later). */
  name?: string;
  at: number;
}

export interface CollectionDef {
  id: string;
  name: string;
  /** Swatch colour used as the series badge. */
  color: string;
  builtIn: boolean;

  // ---- series catalog (STAGE 4.2); all optional
  subtitle?: string;
  description?: string;
  /** Cover image (asset id). Absent: the demo room's cover, then a furniture mosaic. */
  cover?: string;
  releasedAt?: number;
  version?: string;
  creator?: string;
  /** Room shown as the series' demo room (absent: the room using most of the series). */
  demoRoom?: string;
  /**
   * Display order and extra members. Members = furniture whose `collectionId` is this series
   * plus these ids; ids listed here come first, in this order. Removing an id from here never
   * deletes or changes the furniture itself.
   */
  items?: string[];
  /** Hidden from the inventory and the catalog list (furniture keeps working). */
  archived?: boolean;
  createdAt?: number;
  updatedAt?: number;
}

/**
 * The player's own notes on a furniture definition (built-in or custom). Kept outside the
 * definition so built-in furniture is never rewritten. Stored in kv `furnitureMeta`.
 */
export interface FurnitureUserMeta {
  tags?: string[];
  /** Built-in furniture hidden from the inventory (custom furniture uses `archived` on the definition). */
  archived?: boolean;
}

/** Floor / wallpaper materials are flat square patterns projected by the renderer. */
export interface MaterialDef {
  id: string;
  kind: 'floor' | 'wallpaper';
  name: string;
  swatch: string;
}

/**
 * User made floor / wallpaper (FURNITURE LAB). The image is always stored flat
 * (iso tiles are unprojected on import) and repeats every `repeat` tiles.
 * Wallpaper: `repeat` tiles wide; the image keeps its aspect ratio vertically.
 */
export interface CustomMaterial extends MaterialDef {
  custom: true;
  schemaVersion: number;
  assetId: string;
  /** Tiles covered by one image width. */
  repeat: number;
  /** How the source was drawn (kept for re-editing). */
  mode: 'flat' | 'iso';
  /** Wallpaper only: repeat vertically, or stretch one image over the full wall height. */
  fit?: 'repeat' | 'stretch';
  source?: ImageRecipe;
  /** The stored image was mirrored to 2x2 so it repeats without a visible join. */
  mirror?: boolean;
  collectionId?: string;
  tags?: string[];
  archived?: boolean;
  createdAt: number;
  updatedAt: number;
}
