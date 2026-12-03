/**
 * Installed furniture packs (STAGE 4.3), kv `installedPacks`. The record is what lets a pack
 * be recognised when it is imported again: which local furniture / floor / room each pack
 * item became, and the content hash it had, so an update can tell new, changed, unchanged
 * and removed items apart without ever creating a second copy of the whole pack.
 */
import { kvGet, kvSet } from './db';

export interface InstalledItem {
  /** Local id (differs from the pack id when the item was saved as a copy or a new version). */
  local: string;
  /** Content hash of the pack definition that was installed. */
  hash: string;
  /** Furniture version from the manifest. */
  version?: number;
}

export interface InstalledPack {
  id: string;
  name: string;
  version: string;
  collectionId?: string;
  /** Cover asset this pack set on its series (replaced on update only if the player kept it). */
  cover?: string;
  installedAt: number;
  updatedAt: number;
  furniture: Record<string, InstalledItem>;
  materials: Record<string, InstalledItem>;
  /** Pack room id -> local room id. */
  rooms: Record<string, string>;
  /** Pack blueprint id -> local blueprint id (STAGE 4.4). */
  blueprints?: Record<string, string>;
  history: Array<{ version: string; at: number }>;
}

export const INSTALLED_PACKS_KEY = 'installedPacks';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const ID = /^[A-Za-z0-9_\-.:]{1,80}$/;

function items(v: unknown): Record<string, InstalledItem> {
  const out: Record<string, InstalledItem> = {};
  if (!isObj(v)) return out;
  for (const [k, x] of Object.entries(v)) {
    if (!ID.test(k) || !isObj(x) || typeof x.local !== 'string' || !ID.test(x.local) || typeof x.hash !== 'string') continue;
    out[k] = { local: x.local, hash: x.hash.slice(0, 128), ...(typeof x.version === 'number' && Number.isInteger(x.version) ? { version: x.version } : {}) };
  }
  return out;
}

/** Validates stored records (they also come back from backups). */
export function sanitizeInstalled(v: unknown): Record<string, InstalledPack> {
  const out: Record<string, InstalledPack> = {};
  if (!isObj(v)) return out;
  for (const [id, p] of Object.entries(v)) {
    if (!ID.test(id) || !isObj(p) || typeof p.version !== 'string') continue;
    const rooms: Record<string, string> = {};
    if (isObj(p.rooms)) for (const [k, r] of Object.entries(p.rooms)) if (ID.test(k) && typeof r === 'string' && ID.test(r)) rooms[k] = r;
    const blueprints: Record<string, string> = {};
    if (isObj(p.blueprints)) for (const [k, r] of Object.entries(p.blueprints)) if (ID.test(k) && typeof r === 'string' && ID.test(r)) blueprints[k] = r;
    out[id] = {
      id,
      name: typeof p.name === 'string' ? p.name.slice(0, 40) : id,
      version: p.version.slice(0, 30),
      ...(typeof p.collectionId === 'string' && ID.test(p.collectionId) ? { collectionId: p.collectionId } : {}),
      ...(typeof p.cover === 'string' && ID.test(p.cover) ? { cover: p.cover } : {}),
      installedAt: typeof p.installedAt === 'number' ? p.installedAt : 0,
      updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : 0,
      furniture: items(p.furniture),
      materials: items(p.materials),
      rooms,
      ...(Object.keys(blueprints).length ? { blueprints } : {}),
      history: Array.isArray(p.history)
        ? p.history.filter((h): h is { version: string; at: number } => isObj(h) && typeof h.version === 'string' && typeof h.at === 'number').slice(-30)
        : [],
    };
  }
  return out;
}

export async function loadInstalledPacks(): Promise<Record<string, InstalledPack>> {
  return sanitizeInstalled(await kvGet<unknown>(INSTALLED_PACKS_KEY, {}));
}

export async function saveInstalledPack(p: InstalledPack): Promise<void> {
  const all = await loadInstalledPacks();
  all[p.id] = p;
  await kvSet(INSTALLED_PACKS_KEY, all);
}

/** The pack a series came from (export keeps its id so the update is recognised). */
export function packOfSeries(all: Record<string, InstalledPack>, collectionId: string): InstalledPack | undefined {
  return Object.values(all).filter((p) => p.collectionId === collectionId).sort((a, b) => b.updatedAt - a.updatedAt)[0];
}
