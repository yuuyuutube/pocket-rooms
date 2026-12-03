/**
 * FURNITURE PACK import plan (STAGE 4.3), pure: compares a read pack with what this world
 * already has and decides, per item, what an import would do. Nothing here writes data.
 *
 * Matching: the installed-pack record first (pack item -> the local item it became), then the
 * same id. Equality is a content hash of the validated definition with every image replaced by
 * its content id, so identical furniture is recognised even across worlds; timestamps, series
 * and archive flags are not content.
 */
import type { CustomMaterial, FurnitureDefinition } from '../model/types';
import { checkCustomMaterial, checkFurnitureDefinition } from '../model/furnitureSchema';
import { structuralChanges, type StructuralChange } from './editSafety';
import { FILE_PREFIX, compareVersions, type ImportReport, type PackManifest } from './packIO';
import type { InstalledPack } from '../data/packs';

export type ItemStatus = 'new' | 'same' | 'changed' | 'conflict' | 'invalid';

export interface PlanItem {
  /** Index into `report.items`. */
  index: number;
  kind: 'furniture' | 'material';
  packId: string;
  name: string;
  status: ItemStatus;
  /** Local item this pack item corresponds to. */
  local?: string;
  hash?: string;
  /** Changes that can move or invalidate placed furniture (changed furniture only). */
  structural: StructuralChange[];
  /** Rooms that use the local furniture. */
  usedIn: number;
  /** The player edited the local copy after it was installed (never overwritten). */
  edited?: boolean;
  version?: number;
  prevVersion?: number;
  /** Images this world does not have yet (content id, bytes) and the definition size. */
  newImages: Array<[string, number]>;
  jsonBytes: number;
}

export interface PlanRoom {
  index: number;
  id: string;
  name: string;
  /** Local room this pack room already became, or a room with its id (exported from this world). */
  installed?: string;
  error?: string;
}

export interface PlanBlueprint {
  index: number;
  id: string;
  name: string;
  /** Local blueprint this pack blueprint already became. */
  installed?: string;
  error?: string;
}

export interface PackPlan {
  manifest?: PackManifest;
  /** new: never installed; upgrade / same / older: compared with the installed version; loose: no manifest. */
  state: 'new' | 'upgrade' | 'same' | 'older' | 'loose';
  installed?: InstalledPack;
  items: PlanItem[];
  /** Installed items the new version no longer contains. They are kept (placed furniture never disappears). */
  removed: Array<{ kind: 'furniture' | 'material'; packId: string; local: string; name: string }>;
  rooms: PlanRoom[];
  blueprints: PlanBlueprint[];
  /** Dependencies that are not installed (or installed in an older version). */
  missingDeps: Array<{ id: string; name?: string; version?: string; have?: string }>;
  /** The pack was made for a newer game. */
  gameTooOld: boolean;
}

export interface PlanContext {
  installed: Record<string, InstalledPack>;
  furniture(id: string): FurnitureDefinition | undefined;
  isBuiltIn(id: string): boolean;
  material(id: string): CustomMaterial | undefined;
  builtInMaterial(id: string): boolean;
  hasAsset(id: string): boolean;
  /** Rooms that place this furniture. */
  usage(id: string): number;
  roomExists(id: string): boolean;
  /** Local blueprints (absent: none are known). */
  blueprintExists?(id: string): boolean;
  gameVersion: string;
}

export type ExistingPolicy = 'update' | 'skip' | 'copy';

export interface PackChoices {
  items: Set<number>;
  rooms: Set<number>;
  /** Pack blueprints to add (absent: none). */
  blueprints?: Set<number>;
  existing: ExistingPolicy;
}

export type ItemAction =
  | { kind: 'skip'; local?: string }
  | { kind: 'create' }
  | { kind: 'overwrite'; local: string }
  | { kind: 'version'; local: string }
  | { kind: 'copy' };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const NOT_CONTENT = new Set(['id', 'createdAt', 'updatedAt', 'archived', 'collectionId']);

function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (isObj(v)) return Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, canonical(v[k])]));
  return v;
}

async function sha(text: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Content hash of a furniture definition or material (images by content id). */
export async function contentHash(value: FurnitureDefinition | CustomMaterial, imageIds?: Map<string, string>): Promise<string> {
  const swap = (v: unknown): unknown => {
    if (typeof v === 'string') return imageIds && v.startsWith(FILE_PREFIX) ? imageIds.get(v.slice(FILE_PREFIX.length)) ?? v : v;
    if (Array.isArray(v)) return v.map(swap);
    if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)]));
    return v;
  };
  const raw = swap(value);
  const checked = 'custom' in value ? checkCustomMaterial(raw, { assets: () => true }).value : checkFurnitureDefinition(raw, { assets: () => true }).value;
  const body = Object.fromEntries(Object.entries((checked ?? raw) as Record<string, unknown>).filter(([k]) => !NOT_CONTENT.has(k)));
  return sha(JSON.stringify(canonical(body)));
}

export async function planPack(report: ImportReport, ctx: PlanContext): Promise<PackPlan> {
  const manifest = report.manifest;
  const installed = manifest ? ctx.installed[manifest.id] : undefined;
  const state: PackPlan['state'] = !manifest ? 'loose' : !installed ? 'new'
    : ((c) => (c > 0 ? 'upgrade' : c < 0 ? 'older' : 'same'))(compareVersions(manifest.version, installed.version));
  const versions = new Map(manifest?.furniture.map((f) => [f.id, f.version]) ?? []);
  const items: PlanItem[] = [];

  for (const [index, it] of report.items.entries()) {
    const kind = it.kind;
    const p: PlanItem = { index, kind, packId: it.id, name: it.name || it.id, status: 'invalid', structural: [], usedIn: 0, newImages: [], jsonBytes: 0 };
    items.push(p);
    if (!it.value) continue;
    p.hash = await contentHash(it.value, report.imageIds);
    const record = kind === 'furniture' ? installed?.furniture[it.id] : installed?.materials[it.id];
    const exists = (id: string) => (kind === 'furniture' ? !!ctx.furniture(id) : !!ctx.material(id) || ctx.builtInMaterial(id));
    p.local = record && exists(record.local) ? record.local : exists(it.id) ? it.id : undefined;
    if (kind === 'furniture') {
      p.version = versions.get(it.id);
      p.prevVersion = record?.version;
    }
    if (!p.local) p.status = 'new';
    else {
      const builtIn = kind === 'furniture' ? ctx.isBuiltIn(p.local) : ctx.builtInMaterial(p.local);
      const localValue = kind === 'furniture' ? ctx.furniture(p.local) : ctx.material(p.local);
      const localHash = localValue ? await contentHash(localValue) : undefined;
      if (localHash === p.hash) p.status = 'same';
      // the pack did not change this item, but the player did: keep the player's version
      else if (record && record.hash === p.hash && record.local === p.local) p.status = 'same';
      else if (builtIn) p.status = 'conflict';
      else {
        p.status = 'changed';
        p.edited = !!record && record.local === p.local && localHash !== record.hash;
        if (kind === 'furniture' && localValue) {
          p.structural = structuralChanges(localValue as FurnitureDefinition, it.value as FurnitureDefinition);
          p.usedIn = ctx.usage(p.local);
        }
      }
    }
    if (p.status !== 'same') {
      for (const f of it.images.values()) {
        const id = report.imageIds.get(f.path);
        if (id && !ctx.hasAsset(id) && !p.newImages.some(([x]) => x === id)) p.newImages.push([id, f.data.length]);
      }
      p.jsonBytes = JSON.stringify(it.value).length;
    }
  }

  const removed: PackPlan['removed'] = [];
  if (installed) {
    const present = new Set(report.items.map((i) => `${i.kind}:${i.id}`));
    for (const [kind, map] of [['furniture', installed.furniture], ['material', installed.materials]] as const) {
      for (const [packId, rec] of Object.entries(map)) {
        if (present.has(`${kind}:${packId}`)) continue;
        const local = kind === 'furniture' ? ctx.furniture(rec.local) : ctx.material(rec.local);
        if (local) removed.push({ kind, packId, local: rec.local, name: local.name });
      }
    }
  }

  const rooms: PlanRoom[] = report.rooms.map((r, index) => {
    const mapped = installed?.rooms[r.id];
    const local = mapped && ctx.roomExists(mapped) ? mapped : r.id && ctx.roomExists(r.id) ? r.id : undefined;
    return { index, id: r.id, name: r.name || r.id, ...(local ? { installed: local } : {}), ...(r.error || !r.room ? { error: r.error ?? '房間無法讀取' } : {}) };
  });

  const blueprints: PlanBlueprint[] = (report.blueprints ?? []).map((b, index) => {
    const mapped = installed?.blueprints?.[b.id];
    const local = mapped && ctx.blueprintExists?.(mapped) ? mapped : undefined;
    return { index, id: b.id, name: b.name || b.id, ...(local ? { installed: local } : {}), ...(b.error || !b.value ? { error: b.error ?? '藍圖無法讀取' } : {}) };
  });

  const missingDeps: PackPlan['missingDeps'] = [];
  for (const d of manifest?.dependencies ?? []) {
    const have = ctx.installed[d.id];
    if (!have || (d.version && compareVersions(have.version, d.version) < 0)) missingDeps.push({ ...d, ...(have ? { have: have.version } : {}) });
  }

  return {
    manifest, state, installed, items, removed, rooms, blueprints, missingDeps,
    gameTooOld: !!manifest?.gameVersion && compareVersions(manifest.gameVersion, ctx.gameVersion) > 0,
  };
}

/** What importing does with one item under the chosen policy. */
export function itemAction(p: PlanItem, chosen: boolean, policy: ExistingPolicy): ItemAction {
  if (p.status === 'invalid') return { kind: 'skip' };
  if (p.status === 'same' || !chosen) return { kind: 'skip', local: p.local };
  if (p.status === 'new') return { kind: 'create' };
  if (policy === 'skip') return { kind: 'skip', local: p.local };
  if (policy === 'copy' || p.status === 'conflict' || p.edited) return { kind: 'copy' };
  // structural change to furniture that is already placed: STAGE 3 versioning (rooms keep the old one)
  if (p.structural.length && p.usedIn > 0) return { kind: 'version', local: p.local! };
  return { kind: 'overwrite', local: p.local! };
}

/** Everything that needs doing selected; same / broken items and already installed rooms off. */
export function defaultChoices(plan: PackPlan): PackChoices {
  return {
    // an older pack never downgrades by default: only its new items start selected
    items: new Set(plan.items.filter((i) => (plan.state === 'older' ? i.status === 'new' : i.status !== 'same' && i.status !== 'invalid')).map((i) => i.index)),
    rooms: new Set(plan.rooms.filter((r) => !r.error && !r.installed).map((r) => r.index)),
    blueprints: new Set(plan.blueprints.filter((b) => !b.error && !b.installed).map((b) => b.index)),
    existing: 'update',
  };
}

export interface RoomNeeds {
  /** Pack items the room needs that are not selected (select them to import the room). */
  pick: number[];
  /** Furniture / floors that are neither in the pack nor in this world: the room cannot be imported. */
  missing: string[];
}

/** Furniture and floors a pack room needs, under the current choices. */
export function roomNeeds(report: ImportReport, plan: PackPlan, choices: PackChoices, ctx: PlanContext, roomIndex: number): RoomNeeds {
  const r = report.rooms[roomIndex];
  if (!r?.room) return { pick: [], missing: [] };
  return needsOf(r.furniture, r.materials, plan, choices, ctx);
}

/** Furniture a pack blueprint needs, under the current choices (same rules as rooms). */
export function blueprintNeeds(report: ImportReport, plan: PackPlan, choices: PackChoices, ctx: PlanContext, index: number): RoomNeeds {
  const b = report.blueprints?.[index];
  if (!b?.value) return { pick: [], missing: [] };
  return needsOf(b.furniture, [], plan, choices, ctx);
}

function needsOf(furniture: string[], materials: string[], plan: PackPlan, choices: PackChoices, ctx: PlanContext): RoomNeeds {
  const out: RoomNeeds = { pick: [], missing: [] };
  const fromDeps = (id: string, kind: 'furniture' | 'materials') => Object.values(ctx.installed).some((p) => {
    const rec = p[kind][id];
    return !!rec && (kind === 'furniture' ? !!ctx.furniture(rec.local) : !!ctx.material(rec.local));
  });
  const check = (id: string, kind: 'furniture' | 'material') => {
    const p = plan.items.find((i) => i.kind === kind && i.packId === id && i.status !== 'invalid');
    if (p) {
      const a = itemAction(p, choices.items.has(p.index), choices.existing);
      if (a.kind === 'skip' && !a.local) out.pick.push(p.index);
      return;
    }
    const here = kind === 'furniture' ? !!ctx.furniture(id) || fromDeps(id, 'furniture') : ctx.builtInMaterial(id) || !!ctx.material(id) || fromDeps(id, 'materials');
    if (!here) out.missing.push(id);
  };
  for (const id of furniture) check(id, 'furniture');
  for (const id of materials) check(id, 'material');
  return out;
}

/** Bytes the chosen items add (images this world does not have + definitions). */
export function plannedBytes(plan: PackPlan, choices: PackChoices): number {
  const images = new Map<string, number>();
  let n = 0;
  for (const p of plan.items) {
    if (itemAction(p, choices.items.has(p.index), choices.existing).kind === 'skip') continue;
    n += p.jsonBytes;
    for (const [id, b] of p.newImages) images.set(id, b);
  }
  for (const b of images.values()) n += b;
  return n;
}
