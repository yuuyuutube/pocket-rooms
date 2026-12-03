/**
 * BLUEPRINT library (STAGE 4.4): IndexedDB store `blueprints`. Every read goes through
 * `sanitizeBlueprint`; nothing here touches rooms (placed copies are independent).
 */
import { db, kvGet, kvSet } from './db';
import { newId } from '../model/room';
import { sanitizeBlueprint, type Blueprint } from '../model/blueprint';

const listeners = new Set<() => void>();
/** Tells open views (inventory, library) that the stored blueprints changed. */
export function onBlueprintsChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export const blueprintsChanged = () => { for (const fn of [...listeners]) fn(); };

/** Samples are read-only; the player's hearts on them live in kv. */
export const sampleFavorites = {
  get: () => kvGet<string[]>('blueprintSampleFavs', []),
  async toggle(id: string) {
    const cur = await this.get();
    await kvSet('blueprintSampleFavs', cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
    blueprintsChanged();
  },
};

export const blueprintsRepo = {
  async list(): Promise<Blueprint[]> {
    const all = await (await db()).getAll('blueprints');
    return all.map((b) => sanitizeBlueprint(b)).filter((b): b is Blueprint => !!b).sort((a, b) => b.updatedAt - a.updatedAt);
  },
  async get(id: string): Promise<Blueprint | undefined> {
    const b = await (await db()).get('blueprints', id);
    return b ? sanitizeBlueprint(b) : undefined;
  },
  async put(bp: Blueprint): Promise<Blueprint> {
    const clean = sanitizeBlueprint(bp);
    if (!clean) throw new Error('藍圖資料無效');
    await (await db()).put('blueprints', clean);
    blueprintsChanged();
    return clean;
  },
  /** Permanent removal (the UI archives first; deleting asks). */
  async delete(id: string) {
    await (await db()).delete('blueprints', id);
    blueprintsChanged();
  },
  async patch(id: string, patch: Partial<Pick<Blueprint, 'name' | 'category' | 'tags' | 'description' | 'favorite' | 'archived' | 'cover'>>): Promise<Blueprint | undefined> {
    const cur = await this.get(id);
    if (!cur) return undefined;
    const next = { ...cur, ...patch, updatedAt: Date.now() };
    for (const k of Object.keys(patch) as Array<keyof typeof patch>) if (patch[k] === undefined) delete (next as Record<string, unknown>)[k];
    return this.put(next);
  },
  /** A copy with a new id (its own family). */
  async duplicate(id: string, name?: string): Promise<Blueprint | undefined> {
    const cur = await this.get(id);
    if (!cur) return undefined;
    const now = Date.now();
    const copy: Blueprint = { ...JSON.parse(JSON.stringify(cur)), id: newId('bp'), name: name ?? `${cur.name} 複本`, createdAt: now, updatedAt: now, version: 1 };
    delete copy.family;
    delete copy.source;
    delete copy.favorite;
    return this.put(copy);
  },
};

/** Next version number of a blueprint family. */
export function nextVersion(all: Blueprint[], bp: Blueprint): { family: string; version: number } {
  const family = bp.family ?? bp.id;
  const max = Math.max(...all.filter((b) => b.id === family || b.family === family).map((b) => b.version), bp.version);
  return { family, version: max + 1 };
}
