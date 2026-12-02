import { registerModel, type ModelFn } from '../art/models';
import { scalePrims } from '../art/iso3d';
import type {
  CategoryId, FurnitureAnimation, FurnitureDefinition, LocalBox, PlacementMode, PlacementType, Rotation, SurfaceDef, VariantDef, WalkableSurfaceDef,
} from '../model/types';
import { SCHEMA_VERSION } from '../model/types';

/** Built-in definitions use a fixed timestamp so exports stay stable. */
const BUILT_IN_TIME = Date.UTC(2026, 11, 2, 5);

export interface BuiltInSpec {
  id: string;
  name: string;
  category: CategoryId;
  collectionId: string;
  tags?: string[];
  footprint: { w: number; d: number };
  height: number;
  placement?: PlacementType;
  /** stackable small objects: tags used to match surfaces */
  stackTags?: string[];
  surfaces?: SurfaceDef[];
  rotations?: Rotation[];
  collision?: 'solid' | 'rug' | 'none';
  wallElevation?: number;
  /** First variant is the default. */
  variants?: Array<Omit<VariantDef, 'params'> & { params?: Record<string, string> }>;
  model: ModelFn;
  animation?: FurnitureAnimation;
  /** Sort and split the actual polygon surfaces at intersecting furniture joints. */
  joinedSurfaces?: boolean;
  /** Uniform art exaggeration (height must already include it). */
  artScale?: number;
  placementModes?: PlacementMode[];
  collisionVolumes?: LocalBox[];
  walkableSurfaces?: WalkableSurfaceDef[];
  standable?: boolean;
  jumpable?: boolean;
}

export function builtIn(spec: BuiltInSpec): FurnitureDefinition {
  const modelId = `builtin.${spec.id}`;
  const k = spec.artScale ?? 1;
  registerModel(modelId, k === 1 ? spec.model : (p) => scalePrims(spec.model(p), k), spec.joinedSurfaces);
  const placement = spec.placement ?? 'floor';
  return {
    id: spec.id,
    schemaVersion: SCHEMA_VERSION,
    name: spec.name,
    category: spec.category,
    collectionId: spec.collectionId,
    tags: spec.tags ?? [],
    art: { kind: 'procedural', model: modelId },
    footprint: spec.footprint,
    height: spec.height,
    availableRotations: spec.rotations ?? (placement === 'wall' ? [0, 1] : [0, 1, 2, 3]),
    placementType: placement,
    collisionType: spec.collision ?? (placement === 'rug' ? 'rug' : 'solid'),
    stackTags: spec.stackTags ?? [],
    surfaces: spec.surfaces ?? [],
    variants: (spec.variants ?? []).map((v) => ({ ...v, params: v.params ?? {} })),
    wallElevation: spec.wallElevation,
    ...(spec.placementModes ? { placementModes: spec.placementModes } : {}),
    ...(spec.collisionVolumes ? { collisionVolumes: spec.collisionVolumes } : {}),
    ...(spec.walkableSurfaces ? { walkableSurfaces: spec.walkableSurfaces } : {}),
    ...(spec.standable !== undefined ? { standable: spec.standable } : {}),
    ...(spec.jumpable !== undefined ? { jumpable: spec.jumpable } : {}),
    animation: spec.animation ?? null,
    interactionPoints: [],
    createdAt: BUILT_IN_TIME,
    updatedAt: BUILT_IN_TIME,
  };
}

/** Surface helper: rect in the local frame (origin = footprint min corner). */
export function surface(id: string, x0: number, y0: number, x1: number, y1: number, z: number, accepts: string[]): SurfaceDef {
  return { id, rect: { x0, y0, x1, y1 }, z, accepts };
}
