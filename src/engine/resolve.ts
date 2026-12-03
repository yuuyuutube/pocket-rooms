import type { FurnitureDefinition, FurnitureInstance, RoomData, Rotation } from '../model/types';
import { SCHEMA_VERSION } from '../model/types';
import type { WallSide } from './iso';
import {
  type AABB,
  isSpatial,
  nearestRotation,
  rotateLocalPoint,
  rotateLocalRect,
  rotatedSize,
  surfaceById,
  wallSideOfRotation,
  worldCollisionBoxes,
} from './geometry';
import type { LocalRect } from '../model/types';

export interface Catalog {
  get(id: string): FurnitureDefinition | undefined;
}

/** Fully resolved, absolute geometry of one placed instance. */
export interface ResolvedInstance {
  inst: FurnitureInstance;
  def: FurnitureDefinition;
  /** True when the definition could not be found (rendered as a placeholder, data kept intact). */
  missing: boolean;
  absRot: Rotation;
  box: AABB;
  wall?: WallSide;
  parentId?: string;
  /** Nesting depth: 0 for floor / wall items. */
  level: number;
  /** Free 3D item (z kept from its position). */
  spatial?: boolean;
}

export interface ResolvedSurface {
  owner: ResolvedInstance;
  surfaceId: string;
  rect: LocalRect;
  z: number;
  accepts: string[];
  kind: 'items' | 'ground';
}

export const MISSING_DEF: FurnitureDefinition = {
  id: '__missing__',
  schemaVersion: SCHEMA_VERSION,
  name: '?',
  category: 'small',
  collectionId: '',
  tags: [],
  art: { kind: 'procedural', model: 'missing' },
  footprint: { w: 1, d: 1 },
  height: 0.6,
  availableRotations: [0, 1, 2, 3],
  placementType: 'floor',
  collisionType: 'solid',
  stackTags: [],
  surfaces: [],
  variants: [],
  createdAt: 0,
  updatedAt: 0,
};

/** Resolves a single instance given an already resolved parent (or none). */
export function resolveOne(
  inst: FurnitureInstance,
  def: FurnitureDefinition,
  parent: ResolvedInstance | undefined,
  missing = false,
): ResolvedInstance {
  const h = def.height;
  if (parent) {
    const surf = surfaceById(parent.def, inst.surfaceId);
    const absRot = nearestRotation(def, parent.absRot + inst.rotation);
    const s = rotatedSize(def.footprint.w, def.footprint.d, absRot);
    const lp = inst.localPosition ?? { x: parent.def.footprint.w / 2, y: parent.def.footprint.d / 2 };
    const c = rotateLocalPoint(lp.x, lp.y, parent.def.footprint.w, parent.def.footprint.d, parent.absRot);
    const cx = parent.box.x0 + c.x;
    const cy = parent.box.y0 + c.y;
    const z0 = parent.box.z0 + (surf ? surf.z : parent.def.height);
    return {
      inst,
      def,
      missing,
      absRot,
      box: { x0: cx - s.w / 2, y0: cy - s.d / 2, z0, x1: cx + s.w / 2, y1: cy + s.d / 2, z1: z0 + h },
      parentId: parent.inst.instanceId,
      level: parent.level + 1,
    };
  }
  const absRot = nearestRotation(def, inst.rotation);
  const s = rotatedSize(def.footprint.w, def.footprint.d, absRot);
  const { x, y } = inst.position;
  if (def.placementType === 'wall') {
    const wall = wallSideOfRotation(absRot);
    const z0 = inst.position.z;
    const box =
      wall === 'right'
        ? { x0: x, y0: 0, z0, x1: x + s.w, y1: s.d, z1: z0 + h }
        : { x0: 0, y0: y, z0, x1: s.w, y1: y + s.d, z1: z0 + h };
    return { inst, def, missing, absRot, box, wall, level: 0 };
  }
  const spatial = isSpatial(def);
  const z0 = spatial ? inst.position.z : 0;
  return {
    inst,
    def,
    missing,
    absRot,
    box: { x0: x, y0: y, z0, x1: x + s.w, y1: y + s.d, z1: z0 + h },
    level: 0,
    spatial: spatial || undefined,
  };
}

/** World space collision volumes of a resolved instance. */
export function collisionBoxes(r: ResolvedInstance): AABB[] {
  if (!r.def.collisionVolumes?.length) return [r.box];
  return worldCollisionBoxes(r.def, r.absRot, r.box);
}

export type ResolvedMap = Map<string, ResolvedInstance>;

export function resolveRoom(room: RoomData, catalog: Catalog): ResolvedMap {
  const byId = new Map(room.furnitureInstances.map((i) => [i.instanceId, i]));
  const out: ResolvedMap = new Map();
  const visiting = new Set<string>();

  const visit = (inst: FurnitureInstance): ResolvedInstance => {
    const done = out.get(inst.instanceId);
    if (done) return done;
    const found = catalog.get(inst.furnitureId);
    const def = found ?? MISSING_DEF;
    let parent: ResolvedInstance | undefined;
    if (inst.parentInstanceId && !visiting.has(inst.parentInstanceId)) {
      const p = byId.get(inst.parentInstanceId);
      if (p) {
        visiting.add(inst.instanceId);
        parent = visit(p);
        visiting.delete(inst.instanceId);
      }
    }
    // Orphans (parent removed by a bad import) fall back to their stored floor position.
    const r = resolveOne(parent ? inst : { ...inst, parentInstanceId: undefined }, def, parent, !found);
    out.set(inst.instanceId, r);
    return r;
  };

  for (const inst of room.furnitureInstances) visit(inst);
  return out;
}

export function resolvedSurfaces(r: ResolvedInstance): ResolvedSurface[] {
  const { w, d } = r.def.footprint;
  // disabled surfaces accept nothing new; items already standing there still resolve (surfaceById)
  return r.def.surfaces.filter((s) => s.enabled !== false).map((s) => {
    const rr = rotateLocalRect(s.rect, w, d, r.absRot);
    return {
      owner: r,
      surfaceId: s.id,
      rect: { x0: r.box.x0 + rr.x0, y0: r.box.y0 + rr.y0, x1: r.box.x0 + rr.x1, y1: r.box.y0 + rr.y1 },
      z: r.box.z0 + s.z,
      accepts: s.accepts,
      kind: s.kind ?? 'items',
    };
  });
}

/** Instance ids of `id` and all its descendants (depth first, parent first). */
export function subtreeIds(room: RoomData, id: string): string[] {
  const children = new Map<string, string[]>();
  for (const i of room.furnitureInstances) {
    if (!i.parentInstanceId) continue;
    const list = children.get(i.parentInstanceId) ?? [];
    list.push(i.instanceId);
    children.set(i.parentInstanceId, list);
  }
  const out: string[] = [];
  const walk = (x: string) => {
    if (out.includes(x)) return;
    out.push(x);
    for (const c of children.get(x) ?? []) walk(c);
  };
  walk(id);
  return out;
}
