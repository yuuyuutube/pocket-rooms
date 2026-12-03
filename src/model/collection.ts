/**
 * Furniture collection (STAGE 4.2): series records, the player's furniture notes and series
 * membership. Pure functions, no storage.
 */
import type { CollectionDef, FurnitureDefinition, FurnitureUserMeta } from './types';

const ID_RE = /^[A-Za-z0-9_\-.:]{1,80}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const time = (v: unknown) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : undefined);

export const MAX_SERIES_ITEMS = 2000;
export const MAX_FURNITURE_TAGS = 12;

/** Trimmed, unique, at most 12 tags of at most 20 characters. */
export function cleanTags(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const t of v) {
    const s = typeof t === 'string' ? t.trim().slice(0, 20) : '';
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= MAX_FURNITURE_TAGS) break;
  }
  return out;
}

/**
 * Validates a stored or imported series record. Unknown fields are dropped; absent optional
 * fields stay absent. Returns undefined when the record cannot be a series.
 */
export function sanitizeCollection(v: unknown): CollectionDef | undefined {
  if (!isObj(v) || typeof v.id !== 'string' || !ID_RE.test(v.id)) return undefined;
  const name = text(v.name, 30);
  if (!name) return undefined;
  const out: CollectionDef = {
    id: v.id,
    name,
    color: typeof v.color === 'string' && /^#[0-9a-f]{6}$/i.test(v.color) ? v.color : '#f4a7b9',
    builtIn: false,
  };
  const subtitle = text(v.subtitle, 40);
  if (subtitle) out.subtitle = subtitle;
  const description = text(v.description, 400);
  if (description) out.description = description;
  if (typeof v.cover === 'string' && ID_RE.test(v.cover)) out.cover = v.cover;
  const releasedAt = time(v.releasedAt);
  if (releasedAt) out.releasedAt = releasedAt;
  const version = text(v.version, 16);
  if (version) out.version = version;
  const creator = text(v.creator, 40);
  if (creator) out.creator = creator;
  if (typeof v.demoRoom === 'string' && ID_RE.test(v.demoRoom)) out.demoRoom = v.demoRoom;
  if (Array.isArray(v.items)) {
    const items = [...new Set(v.items.filter((x): x is string => typeof x === 'string' && ID_RE.test(x)))].slice(0, MAX_SERIES_ITEMS);
    if (items.length) out.items = items;
  }
  if (v.archived === true) out.archived = true;
  const createdAt = time(v.createdAt);
  if (createdAt) out.createdAt = createdAt;
  const updatedAt = time(v.updatedAt);
  if (updatedAt) out.updatedAt = updatedAt;
  return out;
}

/**
 * The player's presentation choices for a built-in series (cover, demo room, order, archive).
 * Name, colour and text of built-in series always come from the game.
 */
export function builtInOverlay(base: CollectionDef, stored: CollectionDef | undefined): CollectionDef {
  if (!stored) return base;
  const out: CollectionDef = { ...base };
  for (const k of ['cover', 'demoRoom', 'items', 'archived', 'updatedAt'] as const) {
    if (stored[k] !== undefined) (out as unknown as Record<string, unknown>)[k] = stored[k];
  }
  return out;
}

/** What is persisted for a built-in series: only the player's presentation choices. */
export function overlayRecord(c: CollectionDef): CollectionDef {
  const out: CollectionDef = { id: c.id, name: c.name, color: c.color, builtIn: false };
  for (const k of ['cover', 'demoRoom', 'items', 'archived', 'updatedAt'] as const) {
    if (c[k] !== undefined) (out as unknown as Record<string, unknown>)[k] = c[k];
  }
  return out;
}

export function sanitizeUserMeta(v: unknown): Record<string, FurnitureUserMeta> {
  const out: Record<string, FurnitureUserMeta> = {};
  if (!isObj(v)) return out;
  for (const [id, m] of Object.entries(v)) {
    if (!ID_RE.test(id) || !isObj(m)) continue;
    const e: FurnitureUserMeta = {};
    const tags = cleanTags(m.tags);
    if (tags.length) e.tags = tags;
    if (m.archived === true) e.archived = true;
    if (Object.keys(e).length) out[id] = e;
  }
  return out;
}

/**
 * Series members in display order: ids listed in `items` first (in that order), then every
 * other definition whose primary series is this one, in catalog order.
 */
export function seriesMembers(c: CollectionDef, defs: readonly FurnitureDefinition[], get: (id: string) => FurnitureDefinition | undefined): FurnitureDefinition[] {
  const out: FurnitureDefinition[] = [];
  const seen = new Set<string>();
  for (const id of c.items ?? []) {
    const d = get(id);
    if (d && !seen.has(id)) { out.push(d); seen.add(id); }
  }
  for (const d of defs) if (d.collectionId === c.id && !seen.has(d.id)) { out.push(d); seen.add(d.id); }
  return out;
}

/** Every series a definition belongs to (primary first). */
export function seriesOf(def: FurnitureDefinition, collections: readonly CollectionDef[]): CollectionDef[] {
  const primary = collections.find((c) => c.id === def.collectionId);
  const extra = collections.filter((c) => c.id !== def.collectionId && c.items?.includes(def.id));
  return primary ? [primary, ...extra] : extra;
}

/** Moves a member one step in the series order (writes the full order into `items`). */
export function moveMember(c: CollectionDef, members: readonly FurnitureDefinition[], id: string, delta: -1 | 1): CollectionDef {
  const ids = members.map((d) => d.id);
  const i = ids.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= ids.length) return c;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return { ...c, items: ids };
}
