/**
 * BLUEPRINT engine (STAGE 4.4), pure: capture a selection as a blueprint, rotate it, and turn it
 * back into room instances at a point with full validation. Uses the same resolve / placement
 * rules as single items and group operations, so a placed blueprint is exactly as legal as the
 * same furniture placed by hand.
 */
import type { FurnitureDefinition, FurnitureInstance, RoomData, Rotation } from '../model/types';
import type { Blueprint, BlueprintDependency, BlueprintItem, BlueprintOrigin, Vec3 } from '../model/blueprint';
import { BLUEPRINT_SCHEMA_VERSION } from '../model/blueprint';
import { addInstances, createRoom, newId } from '../model/room';
import { EPS } from './config';
import { isSpatial, nearestRotation, rotateVec, rotatedSize, wallSideOfRotation, type AABB } from './geometry';
import { resolveRoom, type Catalog, type ResolvedMap } from './resolve';
import { boundsOf, closureOf, validateMoved, type GroupProblem } from './group';

const r6 = (v: number) => Math.round(v * 1e6) / 1e6;

export interface BlueprintCatalog extends Catalog {
  isBuiltIn?(id: string): boolean;
}

/** A selected item standing on something that is not selected (§9.6). */
export interface SupportIssue {
  id: string;
  parentId: string;
  /** The item may become a free-floating item (its definition supports spatial placement). */
  canFloat: boolean;
}

export function externalSupports(room: RoomData, catalog: Catalog, ids: Iterable<string>): SupportIssue[] {
  const closure = closureOf(room, ids);
  const out: SupportIssue[] = [];
  for (const i of room.furnitureInstances) {
    if (!closure.has(i.instanceId) || !i.parentInstanceId || closure.has(i.parentInstanceId)) continue;
    const def = catalog.get(i.furnitureId);
    out.push({ id: i.instanceId, parentId: i.parentInstanceId, canFloat: !!def && isSpatial(def) });
  }
  return out;
}

/** The selection plus every ancestor that supports it (so nothing in it floats). */
export function withSupports(room: RoomData, ids: Iterable<string>): string[] {
  const byId = new Map(room.furnitureInstances.map((i) => [i.instanceId, i]));
  const out = new Set<string>();
  for (const id of ids) {
    let cur: string | undefined = id;
    for (let n = 0; cur && n < 64 && !out.has(cur); n++) {
      out.add(cur);
      cur = byId.get(cur)?.parentInstanceId;
    }
  }
  return [...out];
}

export interface CaptureMeta {
  id?: string;
  name: string;
  category?: Blueprint['category'];
  tags?: string[];
  description?: string;
  origin?: BlueprintOrigin;
  now?: number;
}

export type CaptureResult =
  | { ok: true; blueprint: Blueprint }
  | { ok: false; reason: 'empty' | 'support' | 'cannot-float' | 'missing'; ids: string[] };

/**
 * Captures selected items (with everything they carry) as a blueprint. Items standing on
 * something outside the selection are refused (`support`) unless `detach` is set; detaching only
 * works for items that can float (spatial definitions) — never silently.
 */
export function captureBlueprint(room: RoomData, catalog: BlueprintCatalog, ids: Iterable<string>, meta: CaptureMeta, opts: { detach?: boolean } = {}): CaptureResult {
  const closure = closureOf(room, ids);
  if (!closure.size) return { ok: false, reason: 'empty', ids: [] };
  const issues = externalSupports(room, catalog, closure);
  if (issues.length && !opts.detach) return { ok: false, reason: 'support', ids: issues.map((i) => i.id) };
  const stuck = issues.filter((i) => !i.canFloat);
  if (stuck.length) return { ok: false, reason: 'cannot-float', ids: stuck.map((i) => i.id) };
  const resolved = resolveRoom(room, catalog);
  const missing = [...closure].filter((id) => resolved.get(id)?.missing);
  if (missing.length) return { ok: false, reason: 'missing', ids: missing };
  const detached = new Set(issues.map((i) => i.id));

  const insts = room.furnitureInstances.filter((i) => closure.has(i.instanceId));
  const boxes = insts.map((i) => resolved.get(i.instanceId)!.box);
  const b = boundsOf(boxes);
  const keyOf = new Map(insts.map((i, n) => [i.instanceId, `k${n + 1}`]));
  const items: BlueprintItem[] = insts.map((i) => {
    const r = resolved.get(i.instanceId)!;
    const key = keyOf.get(i.instanceId)!;
    const base: BlueprintItem = { key, furnitureId: i.furnitureId, rotation: i.rotation, position: { x: 0, y: 0, z: 0 } };
    if (i.variant) base.variant = i.variant;
    if (i.customState) base.customState = JSON.parse(JSON.stringify(i.customState));
    if (i.parentInstanceId && !detached.has(i.instanceId)) {
      base.parentKey = keyOf.get(i.parentInstanceId);
      base.surfaceId = i.surfaceId;
      base.localPosition = i.localPosition ? { ...i.localPosition } : undefined;
      if (!base.localPosition) delete base.localPosition;
      return base;
    }
    // roots (and detached items, which become free items at their exact box)
    base.rotation = r.absRot;
    base.position = { x: r6(r.box.x0 - b.x0), y: r6(r.box.y0 - b.y0), z: r6(r.box.z0 - b.z0) };
    return base;
  });

  const now = meta.now ?? Date.now();
  const bp: Blueprint = {
    id: meta.id ?? newId('bp'),
    schemaVersion: BLUEPRINT_SCHEMA_VERSION,
    name: meta.name,
    category: meta.category ?? 'furniture-set',
    tags: meta.tags ?? [],
    createdAt: now,
    updatedAt: now,
    version: 1,
    origin: meta.origin ?? { kind: 'min' },
    anchor: { x: 0, y: 0, z: 0 },
    bounds: { w: r6(b.x1 - b.x0), d: r6(b.y1 - b.y0), h: r6(b.z1 - b.z0) },
    items,
    dependencies: dependenciesOf(items, catalog),
    rotations: [0],
  };
  if (meta.description) bp.description = meta.description;
  bp.anchor = anchorFor(bp, catalog, bp.origin);
  bp.rotations = supportedRotations(bp, catalog);
  return { ok: true, blueprint: bp };
}

export function dependenciesOf(items: BlueprintItem[], catalog: BlueprintCatalog): BlueprintDependency[] {
  const out: BlueprintDependency[] = [];
  for (const fid of new Set(items.map((i) => i.furnitureId))) {
    const def = catalog.get(fid);
    const dep: BlueprintDependency = { furnitureId: fid, name: def?.name ?? fid };
    if (def?.collectionId) dep.collectionId = def.collectionId;
    if (catalog.isBuiltIn?.(fid)) dep.builtIn = true;
    else if (def && typeof def.updatedAt === 'number') dep.rev = def.updatedAt;
    out.push(dep);
  }
  return out;
}

/** Instances of the blueprint with roots at `at - anchor + position` (no validation). */
function materialize(bp: Blueprint, catalog: Catalog, at: Vec3, idOf: (key: string) => string): FurnitureInstance[] {
  return bp.items.map((it) => {
    const inst: FurnitureInstance = { instanceId: idOf(it.key), furnitureId: it.furnitureId, rotation: it.rotation, position: { x: 0, y: 0, z: 0 } };
    if (it.variant) inst.variant = it.variant;
    if (it.customState) inst.customState = JSON.parse(JSON.stringify(it.customState));
    if (it.parentKey) {
      inst.parentInstanceId = idOf(it.parentKey);
      inst.surfaceId = it.surfaceId;
      if (it.localPosition) inst.localPosition = { ...it.localPosition };
      return inst;
    }
    const x = r6(at.x - bp.anchor.x + it.position.x);
    const y = r6(at.y - bp.anchor.y + it.position.y);
    const z = r6(at.z - bp.anchor.z + it.position.z);
    const def = catalog.get(it.furnitureId);
    if (def?.placementType === 'wall') {
      inst.position = wallSideOfRotation(nearestRotation(def, it.rotation)) === 'right' ? { x, y: 0, z } : { x: 0, y, z };
    } else inst.position = { x, y, z: def && isSpatial(def) ? z : 0 };
    return inst;
  });
}

/** Resolves the blueprint in its own frame (bounds min at 0,0,0) in an empty test room. */
export function resolveBlueprint(bp: Blueprint, catalog: Catalog, at: Vec3 = bp.anchor): { room: RoomData; resolved: ResolvedMap } {
  const room = createRoom('blueprint', 64, 64);
  room.furnitureInstances = materialize(bp, catalog, at, (k) => k);
  return { room, resolved: resolveRoom(room, catalog) };
}

/** Anchor point (blueprint frame) for an origin choice. */
export function anchorFor(bp: Blueprint, catalog: Catalog, origin: BlueprintOrigin): Vec3 {
  switch (origin.kind) {
    case 'center': return { x: r6(bp.bounds.w / 2), y: r6(bp.bounds.d / 2), z: 0 };
    case 'custom': return { x: r6(origin.x), y: r6(origin.y), z: r6(origin.z) };
    case 'item': {
      const { resolved } = resolveBlueprint({ ...bp, anchor: { x: 0, y: 0, z: 0 } }, catalog, { x: 0, y: 0, z: 0 });
      const r = resolved.get(origin.key);
      return r ? { x: r6(r.box.x0), y: r6(r.box.y0), z: r6(r.box.z0) } : { x: 0, y: 0, z: 0 };
    }
    default: return { x: 0, y: 0, z: 0 };
  }
}

const sameSize = (def: FurnitureDefinition, a: number, b: number) => {
  const x = rotatedSize(def.footprint.w, def.footprint.d, a), y = rotatedSize(def.footprint.w, def.footprint.d, b);
  return Math.abs(x.w - y.w) < EPS && Math.abs(x.d - y.d) < EPS;
};

/** Rotation an item gets after `turns`, or undefined when its definition cannot face that way. */
function turnedRotation(def: FurnitureDefinition, abs: number, turns: number): Rotation | undefined {
  const want = ((abs + turns) % 4) as Rotation;
  const got = nearestRotation(def, want);
  if (got === want) return got;
  // symmetric definitions (e.g. a square block with one facing) look the same: keep their facing
  return sameSize(def, got, want) ? nearestRotation(def, abs) : undefined;
}

/**
 * Quarter turns every item supports (§9.8). Wall items never turn with a blueprint; carried
 * items turn with their parent and must have the turned facing too.
 */
export function supportedRotations(bp: Blueprint, catalog: Catalog): Rotation[] {
  const { resolved } = resolveBlueprint(bp, catalog);
  const out: Rotation[] = [0];
  for (const t of [1, 2, 3] as const) {
    let ok = true;
    for (const r of resolved.values()) {
      if (r.missing || r.def.placementType === 'wall' || turnedRotation(r.def, r.absRot, t) === undefined) { ok = false; break; }
    }
    if (ok) out.push(t);
  }
  return out;
}

/** The items that stop a rotation (for the message shown to the player). */
export function rotationBlockers(bp: Blueprint, catalog: Catalog, turns: number): string[] {
  const { resolved } = resolveBlueprint(bp, catalog);
  return [...resolved.values()].filter((r) => r.missing || r.def.placementType === 'wall' || turnedRotation(r.def, r.absRot, turns) === undefined).map((r) => r.inst.instanceId);
}

function turnBox(b: AABB, turns: number): AABB {
  const [ax, ay] = rotateVec(b.x0, b.y0, turns);
  const [bx, by] = rotateVec(b.x1, b.y1, turns);
  return { x0: Math.min(ax, bx), y0: Math.min(ay, by), z0: b.z0, x1: Math.max(ax, bx), y1: Math.max(ay, by), z1: b.z1 };
}

/**
 * The blueprint turned by quarter turns in its own frame: root boxes and the anchor rotate
 * together, then the bounds are moved back to start at 0,0,0. Carried items keep their links
 * (their rotation is relative). Assumes `turns` is supported (see supportedRotations).
 */
export function rotateBlueprint(bp: Blueprint, catalog: Catalog, turns: number): Blueprint {
  const t = ((turns % 4) + 4) % 4;
  if (!t) return bp;
  const { resolved } = resolveBlueprint(bp, catalog);
  const frame: AABB = { x0: 0, y0: 0, z0: 0, x1: bp.bounds.w, y1: bp.bounds.d, z1: bp.bounds.h };
  const tf = turnBox(frame, t);
  const [ax, ay] = rotateVec(bp.anchor.x, bp.anchor.y, t);
  const items = bp.items.map((it) => {
    if (it.parentKey) return it;
    const r = resolved.get(it.key);
    if (!r) return it;
    const box = turnBox(r.box, t);
    const rotation = turnedRotation(r.def, r.absRot, t) ?? r.absRot;
    return { ...it, rotation, position: { x: r6(box.x0 - tf.x0), y: r6(box.y0 - tf.y0), z: it.position.z } };
  });
  const odd = t % 2 === 1;
  return {
    ...bp,
    items,
    anchor: { x: r6(ax - tf.x0), y: r6(ay - tf.y0), z: bp.anchor.z },
    bounds: { w: odd ? bp.bounds.d : bp.bounds.w, d: odd ? bp.bounds.w : bp.bounds.d, h: bp.bounds.h },
  };
}

export interface PlaceResult {
  room: RoomData;
  /** New instance ids, in blueprint order. */
  ids: string[];
  /** Blueprint key → new instance id. */
  idOf: Map<string, string>;
  ok: boolean;
  problems: GroupProblem[];
  /** Placeable, but worth telling: furniture changed since the blueprint was saved, archived furniture. */
  notes: Array<{ id: string; note: 'changed' | 'archived' }>;
  /** World box of the whole placement. */
  bounds: AABB;
}

export interface PlaceOpts {
  turns?: number;
  /** Fixed ids (preview stability); default: fresh ids. */
  idOf?: (key: string) => string;
  archived?: (furnitureId: string) => boolean;
}

/**
 * Places the blueprint with its anchor at `at` (world). Every item is checked with the same
 * rules as hand placement plus: floor furniture must stand on the floor (`ground`), wall
 * furniture must land on its wall (`wall`), definitions must exist (`missing`), and the turn
 * must be supported (`rotation`). Illegal items are reported one by one, never dropped.
 */
export function placeBlueprint(bp: Blueprint, catalog: Catalog, room: RoomData, at: Vec3, opts: PlaceOpts = {}): PlaceResult {
  const turns = (((opts.turns ?? 0) % 4) + 4) % 4;
  const ids = new Map<string, string>();
  const idOf = (k: string) => {
    let v = ids.get(k);
    if (!v) { v = opts.idOf ? opts.idOf(k) : newId('fi'); ids.set(k, v); }
    return v;
  };
  const problems: GroupProblem[] = [];
  if (turns && !bp.rotations.includes(turns as Rotation)) {
    for (const k of rotationBlockers(bp, catalog, turns)) problems.push({ id: idOf(k), reason: 'rotation' });
    if (!problems.length) problems.push({ id: idOf(bp.items[0].key), reason: 'rotation' });
  }
  const rbp = turns && !problems.length ? rotateBlueprint(bp, catalog, turns) : bp;
  const insts = materialize(rbp, catalog, at, idOf);
  const next = addInstances(room, insts);
  const resolved = resolveRoom(next, catalog);
  const newIds = new Set(insts.map((i) => i.instanceId));
  const notes: PlaceResult['notes'] = [];
  for (const it of rbp.items) {
    const id = idOf(it.key);
    const def = catalog.get(it.furnitureId);
    if (!def) { problems.push({ id, reason: 'missing' }); continue; }
    const dep = bp.dependencies.find((d) => d.furnitureId === it.furnitureId);
    if (dep?.rev !== undefined && typeof def.updatedAt === 'number' && def.updatedAt !== dep.rev) notes.push({ id, note: 'changed' });
    if (opts.archived?.(it.furnitureId)) notes.push({ id, note: 'archived' });
    if (it.parentKey) continue;
    const want = { x: r6(at.x - rbp.anchor.x + it.position.x), y: r6(at.y - rbp.anchor.y + it.position.y), z: r6(at.z - rbp.anchor.z + it.position.z) };
    if (def.placementType === 'wall') {
      const side = wallSideOfRotation(nearestRotation(def, it.rotation));
      if ((side === 'right' && Math.abs(want.y) > EPS) || (side === 'left' && Math.abs(want.x) > EPS)) problems.push({ id, reason: 'wall' });
    } else if (!isSpatial(def) && Math.abs(want.z) > EPS) problems.push({ id, reason: 'ground' });
  }
  const flagged = new Set(problems.map((p) => p.id));
  for (const p of validateMoved(next, catalog, newIds, resolved)) if (!flagged.has(p.id)) problems.push(p);
  const boxes = insts.map((i) => resolved.get(i.instanceId)?.box).filter((x): x is AABB => !!x);
  return { room: next, ids: insts.map((i) => i.instanceId), idOf: ids, ok: problems.length === 0, problems, notes, bounds: boundsOf(boxes) };
}
