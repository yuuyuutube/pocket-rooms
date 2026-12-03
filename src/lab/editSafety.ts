/**
 * Edit safety for published furniture (pure): what changed structurally, what that does to
 * every room that already uses the furniture, and a safe migration. Low risk edits (name,
 * tags, series, description, swatches) never need a question.
 */
import type { FurnitureDefinition, FurnitureInstance, RoomData } from '../model/types';
import { resolveOne, resolveRoom, type Catalog } from '../engine/resolve';
import { roomShape, validatePlacement } from '../engine/placement';
import { nearestRotation } from '../engine/geometry';

export interface StructuralChange {
  key: 'footprint' | 'height' | 'collision' | 'anchor' | 'surfaces' | 'rotations' | 'variants' | 'placement';
  text: string;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function anchors(d: FurnitureDefinition) {
  const out: Record<string, unknown> = {};
  const add = (views: Record<string, { anchor: unknown; scale: unknown; mirrorOf?: unknown }> | undefined, k: string) => {
    for (const [r, v] of Object.entries(views ?? {})) if (v) out[`${k}${r}`] = [v.anchor, v.scale, v.mirrorOf];
  };
  if (d.art.kind === 'image') add(d.art.views as never, '');
  for (const v of d.variants) add(v.views as never, `${v.id}:`);
  return out;
}

/** Changes that can move, hide or invalidate furniture already placed in rooms. */
export function structuralChanges(old: FurnitureDefinition, next: FurnitureDefinition): StructuralChange[] {
  const out: StructuralChange[] = [];
  if (!same(old.footprint, next.footprint)) out.push({ key: 'footprint', text: `占地 ${old.footprint.w}×${old.footprint.d} → ${next.footprint.w}×${next.footprint.d}` });
  if (old.height !== next.height) out.push({ key: 'height', text: `高度 ${old.height} → ${next.height}` });
  if (old.collisionType !== next.collisionType || !same(old.collisionVolumes, next.collisionVolumes)) out.push({ key: 'collision', text: '碰撞體積' });
  if (!same(anchors(old), anchors(next))) out.push({ key: 'anchor', text: '錨點或縮放' });
  const sk = (d: FurnitureDefinition) => d.surfaces.map((s) => [s.id, s.rect, s.z, s.accepts, s.enabled !== false]);
  if (!same(sk(old), sk(next))) out.push({ key: 'surfaces', text: '承載面' });
  const lostRot = old.availableRotations.filter((r) => !next.availableRotations.includes(r));
  if (lostRot.length) out.push({ key: 'rotations', text: `移除方向 ${lostRot.join('、')}` });
  const lostVar = old.variants.filter((v) => !next.variants.some((n) => n.id === v.id));
  if (lostVar.length) out.push({ key: 'variants', text: `移除變體 ${lostVar.map((v) => v.name ?? v.id).join('、')}` });
  if (old.placementType !== next.placementType || !same(old.placementModes, next.placementModes) || old.wallElevation !== next.wallElevation
    || !same(old.stackTags, next.stackTags)) out.push({ key: 'placement', text: '擺放規則' });
  return out;
}

export interface RoomImpact {
  roomId: string;
  roomName: string;
  /** Instances of this furniture in the room. */
  count: number;
  /** Placed with a rotation the new version no longer has. */
  rotationGone: number;
  /** Placed with a variant the new version no longer has. */
  variantGone: number;
  /** Items standing on a surface that disappears. */
  surfaceGone: number;
  /** Instances (or items on them) that were valid and become invalid: out of the room, colliding, no longer fitting their surface. */
  invalid: number;
}

const withDef = (catalog: Catalog, def: FurnitureDefinition): Catalog => ({ get: (id) => (id === def.id ? def : catalog.get(id)) });

/** Which instances are valid placements (engine rules, everything else in the room as is). */
function validity(room: RoomData, catalog: Catalog, ids: Set<string>): Map<string, boolean> {
  const resolved = resolveRoom(room, catalog);
  const shape = roomShape(room);
  const out = new Map<string, boolean>();
  for (const id of ids) {
    const r = resolved.get(id);
    if (!r) continue;
    const parent = r.parentId ? resolved.get(r.parentId) : undefined;
    const cand = resolveOne(r.inst, r.def, parent);
    out.set(id, validatePlacement(shape, resolved, cand, new Set()).ok);
  }
  return out;
}

export function roomImpact(room: RoomData, old: FurnitureDefinition, next: FurnitureDefinition, catalog: Catalog): RoomImpact | null {
  const mine = room.furnitureInstances.filter((i) => i.furnitureId === old.id);
  if (!mine.length) return null;
  const mineIds = new Set(mine.map((i) => i.instanceId));
  const children = room.furnitureInstances.filter((i) => i.parentInstanceId && mineIds.has(i.parentInstanceId));
  const surfaces = new Set(next.surfaces.map((s) => s.id));
  const variants = new Set(next.variants.map((v) => v.id));
  const wall = next.placementType === 'wall';
  const rotOk = (i: FurnitureInstance) => i.parentInstanceId || (wall ? i.rotation < 2 : next.availableRotations.includes(i.rotation));
  // every item in the room: a bigger footprint can also make a neighbour collide
  const watch = new Set(room.furnitureInstances.map((i) => i.instanceId));
  const before = validity(room, withDef(catalog, old), watch);
  const after = validity(room, withDef(catalog, next), watch);
  let invalid = 0;
  for (const [id, ok] of after) if (!ok && before.get(id)) invalid++;
  return {
    roomId: room.id, roomName: room.name, count: mine.length,
    rotationGone: mine.filter((i) => !rotOk(i)).length,
    variantGone: mine.filter((i) => i.variant && !variants.has(i.variant)).length,
    surfaceGone: children.filter((c) => c.surfaceId && !surfaces.has(c.surfaceId)).length,
    invalid,
  };
}

export const impactProblems = (i: RoomImpact) => i.rotationGone + i.variantGone + i.surfaceGone + i.invalid;

/**
 * Safe migration of one room to the new version: removed rotations -> the nearest available
 * one, removed variants -> the default, items on a removed surface -> the first surface.
 * Nothing is deleted; items that no longer fit stay where they are (the report says how many).
 */
export function migrateRoom(room: RoomData, next: FurnitureDefinition): RoomData {
  const mineIds = new Set(room.furnitureInstances.filter((i) => i.furnitureId === next.id).map((i) => i.instanceId));
  if (!mineIds.size) return room;
  const surfaces = next.surfaces.filter((s) => s.enabled !== false);
  const variants = new Set(next.variants.map((v) => v.id));
  const items = room.furnitureInstances.map((i) => {
    if (mineIds.has(i.instanceId)) {
      const n: FurnitureInstance = { ...i };
      if (!i.parentInstanceId) n.rotation = next.placementType === 'wall' ? ((i.rotation % 2) as typeof i.rotation) : nearestRotation(next, i.rotation);
      if (i.variant && !variants.has(i.variant)) delete n.variant;
      return n;
    }
    if (i.parentInstanceId && mineIds.has(i.parentInstanceId) && i.surfaceId && !next.surfaces.some((s) => s.id === i.surfaceId) && surfaces.length) {
      return { ...i, surfaceId: surfaces[0].id };
    }
    return i;
  });
  return { ...room, furnitureInstances: items, updatedAt: Date.now() };
}
