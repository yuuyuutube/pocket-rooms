import type { CollectionDef, CustomMaterial, FurnitureDefinition, FurnitureUserMeta } from '../model/types';
import type { Catalog } from '../engine/resolve';
import { MY_FIRST_ROOM } from '../content/furniture/my-first-room';
import { BLOCK_STUDIO } from '../content/furniture/block-studio';
import { CHRISTMAS } from '../content/furniture/christmas';
import { SNOWVIEW_INN } from '../content/furniture/snowview-inn';
import { SHEEP_NEW_YEAR } from '../content/furniture/sheep-new-year';
import { BUILT_IN_COLLECTIONS, USER_SERIES } from '../content/collections';
import { builtInOverlay, cleanTags, overlayRecord, sanitizeCollection, sanitizeUserMeta, seriesMembers } from '../model/collection';
import { newId } from '../model/room';
import { kvGet, kvSet } from './db';
import { collectionsRepo, furnitureRepo, materialsRepo } from './repo';
import { checkCustomMaterial, checkFurnitureDefinition } from '../model/furnitureSchema';
import { getAsset } from './assets';
import { installCustomMaterial } from '../art/customMaterials';

/**
 * Built-in + user furniture definitions. The engine only sees the Catalog interface.
 * Published lab furniture is added at runtime (no reload); archived definitions stay
 * resolvable for rooms but are hidden from the inventory.
 */
export class FurnitureCatalog implements Catalog {
  private map = new Map<string, FurnitureDefinition>();
  private ordered: FurnitureDefinition[] = [];
  private visible?: FurnitureDefinition[];
  private listeners = new Set<() => void>();
  private builtInIds = new Set<string>();
  /** Temporary definitions (lab test room). Never persisted, win over published ones. */
  private overlay = new Map<string, FurnitureDefinition>();
  collections: CollectionDef[] = [...BUILT_IN_COLLECTIONS];
  /** The player's tags / archive flags per definition (kv `furnitureMeta`). Never written into built-in definitions. */
  userMeta: Record<string, FurnitureUserMeta> = {};
  materials: CustomMaterial[] = [];

  constructor() {
    for (const d of [...MY_FIRST_ROOM, ...BLOCK_STUDIO, ...CHRISTMAS, ...SNOWVIEW_INN, ...SHEEP_NEW_YEAR]) {
      this.add(d);
      this.builtInIds.add(d.id);
    }
  }

  private add(d: FurnitureDefinition) {
    if (!this.map.has(d.id)) this.ordered.push(d);
    else this.ordered = this.ordered.map((x) => (x.id === d.id ? d : x));
    this.map.set(d.id, d);
    this.visible = undefined;
  }

  /** Loads user-made definitions, series and materials. Invalid records are skipped, never deleted. */
  async loadCustom() {
    try {
      for (const raw of await furnitureRepo.list()) {
        const { value, issues } = checkFurnitureDefinition(raw);
        if (value && !this.builtInIds.has(value.id)) this.add(value);
        else console.warn('custom furniture skipped', (raw as { id?: string })?.id, issues);
      }
      for (const raw of await collectionsRepo.list()) {
        const c = sanitizeCollection(raw);
        if (!c) { console.warn('series skipped', (raw as { id?: string })?.id); continue; }
        const i = this.collections.findIndex((x) => x.id === c.id);
        if (i >= 0 && this.collections[i].builtIn) this.collections[i] = builtInOverlay(this.collections[i], c);
        else if (i < 0) this.collections.push(c);
      }
      this.userMeta = sanitizeUserMeta(await kvGet('furnitureMeta', {}));
      for (const raw of await materialsRepo.list()) {
        const { value } = checkCustomMaterial(raw);
        if (!value) continue;
        const blob = await getAsset(value.assetId);
        if (!blob) { console.warn('material image missing', value.id); continue; }
        await installCustomMaterial(value, blob);
        this.materials.push(value);
      }
    } catch (e) {
      console.warn('custom furniture unavailable', e);
    }
  }

  isBuiltIn(id: string) {
    return this.builtInIds.has(id);
  }

  /** Makes a published definition usable immediately (and persists it). */
  async publish(def: FurnitureDefinition) {
    if (this.builtInIds.has(def.id)) throw new Error('built-in id');
    await furnitureRepo.put(def);
    this.add(def);
    this.emit();
  }

  /**
   * Collection archive (STAGE 4.2): custom furniture flags its definition, built-in furniture
   * is only hidden through the player's notes; built-in definitions are never rewritten.
   */
  async archiveFurniture(id: string, archived: boolean) {
    if (!this.map.has(id)) return;
    if (this.builtInIds.has(id)) await this.setMeta(id, { archived: archived || undefined });
    else await this.setArchived(id, archived);
  }

  /** Lab archive of a custom definition. Built-in definitions are protected (no-op). */
  async setArchived(id: string, archived: boolean) {
    const d = this.map.get(id);
    if (!d || this.builtInIds.has(id)) return;
    const next: FurnitureDefinition = { ...d, updatedAt: Date.now() };
    if (archived) next.archived = true;
    else delete next.archived;
    await this.publish(next);
  }

  isArchived(id: string) {
    return !!this.map.get(id)?.archived || !!this.userMeta[id]?.archived;
  }

  meta(id: string): FurnitureUserMeta {
    return this.userMeta[id] ?? {};
  }

  async setMeta(id: string, patch: Partial<FurnitureUserMeta>) {
    const next: FurnitureUserMeta = { ...this.userMeta[id], ...patch };
    if (patch.tags) next.tags = cleanTags(patch.tags);
    for (const k of Object.keys(next) as Array<keyof FurnitureUserMeta>) {
      const v = next[k];
      if (v === undefined || v === false || (Array.isArray(v) && !v.length)) delete next[k];
    }
    const all = { ...this.userMeta };
    if (Object.keys(next).length) all[id] = next;
    else delete all[id];
    await kvSet('furnitureMeta', all);
    this.userMeta = all;
    this.emit();
  }

  /**
   * Saves a series. Built-in series only keep the player's presentation choices (cover,
   * demo room, order, archive); their name and text always come from the game.
   */
  async saveCollection(c: CollectionDef) {
    const i = this.collections.findIndex((x) => x.id === c.id);
    const now = Date.now();
    if (i >= 0 && this.collections[i].builtIn) {
      const base = BUILT_IN_COLLECTIONS.find((x) => x.id === c.id)!;
      const stored = overlayRecord({ ...c, name: base.name, color: base.color, updatedAt: now });
      await collectionsRepo.put(stored);
      this.collections[i] = builtInOverlay(base, stored);
    } else {
      const clean = sanitizeCollection({ ...c, createdAt: c.createdAt ?? now, updatedAt: now });
      if (!clean) throw new Error('invalid series');
      await collectionsRepo.put(clean);
      if (i >= 0) this.collections[i] = clean;
      else this.collections.push(clean);
    }
    this.emit();
  }

  async createCollection(name: string, color: string): Promise<CollectionDef> {
    const c: CollectionDef = { id: newId('series'), name: name.trim().slice(0, 30) || '新系列', color, builtIn: false };
    await this.saveCollection(c);
    return this.collection(c.id)!;
  }

  /** Series members in display order (the inventory and the catalog read the same list). */
  seriesItems(id: string, includeArchived = false): FurnitureDefinition[] {
    const c = this.collection(id);
    if (!c) return [];
    const all = seriesMembers(c, this.ordered, (x) => this.map.get(x));
    return includeArchived ? all : all.filter((d) => !this.isArchived(d.id));
  }

  /** Series shown in the inventory and the catalog (archived ones hidden). */
  liveCollections(): CollectionDef[] {
    return this.collections.filter((c) => !c.archived);
  }

  async addToSeries(seriesId: string, ids: string[]) {
    const c = this.collection(seriesId);
    if (!c) return;
    const order = this.seriesItems(seriesId, true).map((d) => d.id);
    const extra = ids.filter((id) => this.map.has(id) && !order.includes(id));
    if (!extra.length) return;
    await this.saveCollection({ ...c, items: [...order, ...extra] });
  }

  /** Can a furniture leave this series? Built-in furniture always stays in its own built-in series. */
  canRemoveFromSeries(seriesId: string, defId: string) {
    const d = this.map.get(defId);
    if (!d) return false;
    if (d.collectionId !== seriesId) return true;
    return !this.builtInIds.has(defId) && seriesId !== USER_SERIES.id;
  }

  /**
   * Removes a furniture from a series without deleting it. Extra members just leave the list;
   * custom furniture whose primary series this is moves to "我的家具".
   */
  async removeFromSeries(seriesId: string, defId: string): Promise<boolean> {
    if (!this.canRemoveFromSeries(seriesId, defId)) return false;
    const d = this.map.get(defId)!;
    if (d.collectionId === seriesId) {
      if (!this.collection(USER_SERIES.id)) await this.saveCollection(USER_SERIES);
      await this.publish({ ...d, collectionId: USER_SERIES.id, updatedAt: Date.now() });
    }
    const c = this.collection(seriesId);
    if (c?.items?.includes(defId)) await this.saveCollection({ ...c, items: c.items.filter((x) => x !== defId) });
    return true;
  }

  /**
   * Merges a custom series into another one: every member joins the target (custom furniture
   * changes its primary series, built-in furniture is listed), then the source is deleted.
   */
  async mergeSeries(fromId: string, intoId: string) {
    const from = this.collection(fromId);
    const into = this.collection(intoId);
    if (!from || !into || from.builtIn || fromId === intoId) return;
    const members = this.seriesItems(fromId, true);
    const order = this.seriesItems(intoId, true).map((d) => d.id);
    for (const d of members) if (!order.includes(d.id)) order.push(d.id);
    for (const d of members) {
      if (d.collectionId === fromId && !this.builtInIds.has(d.id)) await this.publish({ ...d, collectionId: intoId, updatedAt: Date.now() });
    }
    await this.saveCollection({ ...this.collection(intoId)!, items: order });
    await this.deleteCollection(fromId);
  }

  /** Deletes a custom series that no furniture uses as its primary series. */
  async deleteCollection(id: string) {
    const c = this.collection(id);
    if (!c || c.builtIn) return;
    if (this.ordered.some((d) => d.collectionId === id)) throw new Error('series not empty');
    await collectionsRepo.delete(id);
    this.collections = this.collections.filter((x) => x.id !== id);
    this.emit();
  }

  /**
   * Copies any definition (built-in included) as a new custom furniture. The original is never
   * touched; a copy of built-in furniture goes to "我的家具".
   */
  async duplicateDefinition(id: string): Promise<FurnitureDefinition | undefined> {
    const d = this.map.get(id);
    if (!d) return undefined;
    const now = Date.now();
    const copy: FurnitureDefinition = JSON.parse(JSON.stringify(d));
    copy.id = newId('lab');
    copy.name = `${d.name} 2`.slice(0, 40);
    copy.createdAt = now;
    copy.updatedAt = now;
    delete copy.archived;
    if (this.builtInIds.has(id)) {
      copy.collectionId = USER_SERIES.id;
      copy.source = copy.source ?? `複製自內建家具「${d.name}」`;
      if (!this.collection(USER_SERIES.id)) await this.saveCollection(USER_SERIES);
    }
    await this.publish(copy);
    return copy;
  }

  async publishMaterial(m: CustomMaterial, blob: Blob) {
    await materialsRepo.put(m);
    await installCustomMaterial(m, blob);
    const i = this.materials.findIndex((x) => x.id === m.id);
    if (i >= 0) this.materials[i] = m;
    else this.materials.push(m);
    this.emit();
  }

  /** Hides a custom floor / wallpaper from the inventory; rooms using it keep it. */
  async setMaterialArchived(id: string, archived: boolean) {
    const m = this.material(id);
    if (!m) return;
    const next: CustomMaterial = { ...m, updatedAt: Date.now() };
    if (archived) next.archived = true;
    else delete next.archived;
    const blob = await getAsset(next.assetId);
    if (!blob) throw new Error('material image missing');
    await this.publishMaterial(next, blob);
  }

  material(id: string) {
    return this.materials.find((m) => m.id === id);
  }

  /** Lab test room: temporarily resolve these definitions (by id) instead of the catalog's. */
  setOverlay(defs: FurnitureDefinition[]) {
    this.overlay = new Map(defs.map((d) => [d.id, d]));
    this.emit();
  }

  get(id: string) {
    return this.overlay.get(id) ?? this.map.get(id);
  }

  /** Inventory list (archived definitions hidden). */
  list(): FurnitureDefinition[] {
    if (!this.visible) {
      const vis = this.ordered.map((d) => this.overlay.get(d.id) ?? d).filter((d) => !d.archived && !this.userMeta[d.id]?.archived);
      for (const d of this.overlay.values()) if (!this.map.has(d.id)) vis.push(d);
      this.visible = vis;
    }
    return this.visible;
  }

  /** Every definition, archived included. */
  all(): FurnitureDefinition[] {
    return this.ordered;
  }

  /** User made definitions (lab library). */
  custom(): FurnitureDefinition[] {
    return this.ordered.filter((d) => !this.builtInIds.has(d.id));
  }

  collection(id: string) {
    return this.collections.find((c) => c.id === id);
  }

  onChange(fn: () => void) {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  private emit() {
    this.visible = undefined;
    for (const l of this.listeners) l();
  }
}
