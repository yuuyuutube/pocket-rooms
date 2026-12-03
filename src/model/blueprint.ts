/**
 * BLUEPRINT data (STAGE 4.4): a saved arrangement of existing furniture, independent of any
 * room. Pure data: it references furniture definitions by id and never copies art. Placed
 * instances get fresh instance ids; editing a blueprint never changes rooms it was placed in.
 * Format: docs/BLUEPRINT_SCHEMA.md.
 */
import type { Rotation } from './types';
import { ENGINE } from '../engine/config';

export const BLUEPRINT_SCHEMA_VERSION = 1;
export const BLUEPRINT_LIMITS = { items: 2000, name: 60, tags: 20, tag: 24, description: 600 };

export const BLUEPRINT_CATEGORIES = [
  { id: 'stairs', name: '階梯' },
  { id: 'furniture-set', name: '家具組合' },
  { id: 'building', name: '建築' },
  { id: 'garden', name: '庭院' },
  { id: 'sky', name: '空中平台' },
  { id: 'shop', name: '店鋪設備' },
  { id: 'art', name: '藝術裝置' },
  { id: 'illusion', name: '錯視作品' },
  { id: 'festive', name: '節慶裝飾' },
] as const;
export type BlueprintCategory = (typeof BLUEPRINT_CATEGORIES)[number]['id'];
const CATEGORY_IDS = new Set<string>(BLUEPRINT_CATEGORIES.map((c) => c.id));

export interface Vec3 { x: number; y: number; z: number }

/** How the placement anchor was chosen (kept so the editor can show it again). */
export type BlueprintOrigin =
  | { kind: 'min' }
  | { kind: 'center' }
  | { kind: 'item'; key: string }
  | { kind: 'custom'; x: number; y: number; z: number };

/**
 * One furniture item. Roots: `position` is the item's box min corner in the blueprint frame
 * (bounds min = 0,0,0) and `rotation` is absolute. Carried items (`parentKey`) use the same
 * relative fields as room instances: surface, local position, rotation relative to the parent.
 */
export interface BlueprintItem {
  key: string;
  furnitureId: string;
  variant?: string;
  rotation: Rotation;
  position: Vec3;
  parentKey?: string;
  surfaceId?: string;
  localPosition?: { x: number; y: number };
  customState?: Record<string, unknown>;
}

export interface BlueprintDependency {
  furnitureId: string;
  /** Name when saved (shown when the definition is missing). */
  name: string;
  collectionId?: string;
  /** `updatedAt` of a custom definition when saved (built-ins: absent). */
  rev?: number;
  builtIn?: boolean;
}

export interface Blueprint {
  id: string;
  schemaVersion: number;
  name: string;
  category: BlueprintCategory;
  tags: string[];
  description?: string;
  /** Cover image (asset id). */
  cover?: string;
  createdAt: number;
  updatedAt: number;
  favorite?: boolean;
  archived?: boolean;
  /** Version number within a family (1 = first). Versions are separate blueprints. */
  version: number;
  /** Id of the first version (absent on the first version itself). */
  family?: string;
  origin: BlueprintOrigin;
  /** Where the origin sits in the blueprint frame. */
  anchor: Vec3;
  bounds: { w: number; d: number; h: number };
  items: BlueprintItem[];
  dependencies: BlueprintDependency[];
  /** Quarter turns every item supports (always includes 0). */
  rotations: Rotation[];
  /** Illusion art: the view it is meant to be seen from (zoom relative to fitting the blueprint). */
  camera?: { zoom: number };
  /** Where it came from (pack install). */
  source?: { kind: 'pack'; packId: string; version: string; key: string };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, fallback: number) => (typeof v === 'number' && isFinite(v) ? v : fallback);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const ID_RE = /^[A-Za-z0-9_\-.:]{1,80}$/;
const rot = (v: unknown): Rotation => ([0, 1, 2, 3].includes(v as number) ? (v as Rotation) : 0);
const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
const MAX_COORD = 512;

function vec(v: unknown): Vec3 {
  const o = isObj(v) ? v : {};
  const c = (x: unknown) => r6(Math.max(-MAX_COORD, Math.min(MAX_COORD, num(x, 0))));
  return { x: c(o.x), y: c(o.y), z: c(o.z) };
}

function sanitizeItem(v: unknown): BlueprintItem | undefined {
  if (!isObj(v)) return undefined;
  const key = str(v.key, 80);
  const furnitureId = str(v.furnitureId, 80);
  if (!ID_RE.test(key) || !ID_RE.test(furnitureId)) return undefined;
  const out: BlueprintItem = { key, furnitureId, rotation: rot(v.rotation), position: vec(v.position) };
  if (typeof v.variant === 'string' && v.variant) out.variant = str(v.variant, 60);
  if (typeof v.parentKey === 'string' && ID_RE.test(v.parentKey)) {
    out.parentKey = v.parentKey;
    out.surfaceId = str(v.surfaceId, 60) || 'top';
    const lp = isObj(v.localPosition) ? v.localPosition : {};
    out.localPosition = { x: r6(num(lp.x, 0.5)), y: r6(num(lp.y, 0.5)) };
  }
  if (isObj(v.customState) && JSON.stringify(v.customState).length < 4096) out.customState = JSON.parse(JSON.stringify(v.customState));
  return out;
}

function sanitizeOrigin(v: unknown, keys: Set<string>): BlueprintOrigin {
  if (!isObj(v)) return { kind: 'min' };
  if (v.kind === 'center') return { kind: 'center' };
  if (v.kind === 'item' && typeof v.key === 'string' && keys.has(v.key)) return { kind: 'item', key: v.key };
  if (v.kind === 'custom') { const p = vec(v); return { kind: 'custom', x: p.x, y: p.y, z: p.z }; }
  return { kind: 'min' };
}

/**
 * Validates and repairs a blueprint (storage, import, backup). Unknown fields are dropped, links
 * to missing keys are cut (the item becomes a root at its stored position), cycles are broken.
 * Returns undefined when it is not a usable blueprint.
 */
export function sanitizeBlueprint(v: unknown): Blueprint | undefined {
  if (!isObj(v)) return undefined;
  const id = str(v.id, 80);
  if (!ID_RE.test(id)) return undefined;
  const schemaVersion = num(v.schemaVersion, BLUEPRINT_SCHEMA_VERSION);
  if (schemaVersion > BLUEPRINT_SCHEMA_VERSION) return undefined;
  if (!Array.isArray(v.items) || v.items.length > BLUEPRINT_LIMITS.items) return undefined;
  const items: BlueprintItem[] = [];
  const keys = new Set<string>();
  for (const raw of v.items) {
    const it = sanitizeItem(raw);
    if (it && !keys.has(it.key)) { items.push(it); keys.add(it.key); }
  }
  if (!items.length) return undefined;
  // parent links: only to existing keys, no cycles
  const byKey = new Map(items.map((i) => [i.key, i]));
  for (const it of items) {
    if (!it.parentKey) continue;
    let p: string | undefined = it.parentKey;
    let ok = byKey.has(p);
    for (let n = 0; ok && p && n < 64; n++) {
      if (p === it.key) ok = false;
      p = byKey.get(p)?.parentKey;
    }
    if (!ok || p) { delete it.parentKey; delete it.surfaceId; delete it.localPosition; }
  }
  const name = str(v.name, BLUEPRINT_LIMITS.name) || '未命名藍圖';
  const now = Date.now();
  const b = isObj(v.bounds) ? v.bounds : {};
  const dim = (x: unknown) => r6(Math.max(0, Math.min(MAX_COORD, num(x, 0))));
  const out: Blueprint = {
    id,
    schemaVersion: BLUEPRINT_SCHEMA_VERSION,
    name,
    category: CATEGORY_IDS.has(v.category as string) ? (v.category as BlueprintCategory) : 'furniture-set',
    tags: Array.isArray(v.tags) ? [...new Set(v.tags.map((t) => str(t, BLUEPRINT_LIMITS.tag)).filter(Boolean))].slice(0, BLUEPRINT_LIMITS.tags) : [],
    createdAt: num(v.createdAt, now),
    updatedAt: num(v.updatedAt, now),
    version: Math.max(1, Math.floor(num(v.version, 1))),
    origin: sanitizeOrigin(v.origin, keys),
    anchor: vec(v.anchor),
    bounds: { w: dim(b.w), d: dim(b.d), h: dim(b.h) },
    items,
    dependencies: [],
    rotations: [0],
  };
  const desc = str(v.description, BLUEPRINT_LIMITS.description);
  if (desc) out.description = desc;
  if (typeof v.cover === 'string' && ID_RE.test(v.cover)) out.cover = v.cover;
  if (v.favorite === true) out.favorite = true;
  if (v.archived === true) out.archived = true;
  if (typeof v.family === 'string' && ID_RE.test(v.family) && v.family !== id) out.family = v.family;
  const usedIds = new Set(items.map((i) => i.furnitureId));
  const deps = Array.isArray(v.dependencies) ? v.dependencies : [];
  const seen = new Set<string>();
  for (const d of deps) {
    if (!isObj(d)) continue;
    const fid = str(d.furnitureId, 80);
    if (!usedIds.has(fid) || seen.has(fid)) continue;
    seen.add(fid);
    const dep: BlueprintDependency = { furnitureId: fid, name: str(d.name, 60) || fid };
    if (typeof d.collectionId === 'string' && ID_RE.test(d.collectionId)) dep.collectionId = d.collectionId;
    if (typeof d.rev === 'number' && isFinite(d.rev)) dep.rev = d.rev;
    if (d.builtIn === true) dep.builtIn = true;
    out.dependencies.push(dep);
  }
  for (const fid of usedIds) if (!seen.has(fid)) out.dependencies.push({ furnitureId: fid, name: fid });
  const rots = Array.isArray(v.rotations) ? [...new Set(v.rotations.filter((r) => [0, 1, 2, 3].includes(r as number)))] as Rotation[] : [];
  out.rotations = rots.includes(0) ? rots.sort() : [0, ...rots].sort() as Rotation[];
  if (isObj(v.camera) && typeof v.camera.zoom === 'number' && v.camera.zoom > 0.05 && v.camera.zoom < 20) out.camera = { zoom: r6(v.camera.zoom) };
  if (isObj(v.source) && v.source.kind === 'pack' && typeof v.source.packId === 'string' && typeof v.source.key === 'string') {
    out.source = { kind: 'pack', packId: str(v.source.packId, 80), version: str(v.source.version, 40), key: str(v.source.key, 80) };
  }
  return out;
}

/** Item count, footprint and height for cards. */
export function blueprintStats(bp: Blueprint) {
  return { count: bp.items.length, w: bp.bounds.w, d: bp.bounds.d, h: bp.bounds.h };
}

/** Grid step a blueprint snaps to when placed (whole cells when every root sits on whole cells). */
export function blueprintStep(bp: Blueprint): number {
  const whole = (v: number) => Math.abs(v - Math.round(v)) < 1e-6;
  return bp.items.every((i) => i.parentKey || (whole(i.position.x) && whole(i.position.y))) ? 1 : ENGINE.subGrid;
}

export function categoryName(id: string): string {
  return BLUEPRINT_CATEGORIES.find((c) => c.id === id)?.name ?? id;
}
