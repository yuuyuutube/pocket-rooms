import type { CollectionDef, CustomMaterial, FurnitureDefinition } from '../model/types';
import type { Catalog } from '../engine/resolve';
import { MY_FIRST_ROOM } from '../content/furniture/my-first-room';
import { BLOCK_STUDIO } from '../content/furniture/block-studio';
import { CHRISTMAS } from '../content/furniture/christmas';
import { SNOWVIEW_INN } from '../content/furniture/snowview-inn';
import { SHEEP_NEW_YEAR } from '../content/furniture/sheep-new-year';
import { BUILT_IN_COLLECTIONS } from '../content/collections';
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
      for (const c of await collectionsRepo.list()) if (!this.collection(c.id)) this.collections.push({ ...c, builtIn: false });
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

  async setArchived(id: string, archived: boolean) {
    const d = this.map.get(id);
    if (!d || this.builtInIds.has(id)) return;
    const next: FurnitureDefinition = { ...d, updatedAt: Date.now() };
    if (archived) next.archived = true;
    else delete next.archived;
    await this.publish(next);
  }

  async saveCollection(c: CollectionDef) {
    await collectionsRepo.put({ ...c, builtIn: false });
    const i = this.collections.findIndex((x) => x.id === c.id);
    if (i >= 0) this.collections[i] = { ...c, builtIn: false };
    else this.collections.push({ ...c, builtIn: false });
    this.emit();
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
      const vis = this.ordered.map((d) => this.overlay.get(d.id) ?? d).filter((d) => !d.archived);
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
