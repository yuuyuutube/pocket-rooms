import type { CollectionDef, FurnitureDefinition } from '../model/types';
import type { Catalog } from '../engine/resolve';
import { MY_FIRST_ROOM } from '../content/furniture/my-first-room';
import { BLOCK_STUDIO } from '../content/furniture/block-studio';
import { CHRISTMAS } from '../content/furniture/christmas';
import { SNOWVIEW_INN } from '../content/furniture/snowview-inn';
import { SHEEP_NEW_YEAR } from '../content/furniture/sheep-new-year';
import { BUILT_IN_COLLECTIONS } from '../content/collections';
import { furnitureRepo } from './repo';

/** Built-in + user furniture definitions. The engine only sees the Catalog interface. */
export class FurnitureCatalog implements Catalog {
  private map = new Map<string, FurnitureDefinition>();
  private ordered: FurnitureDefinition[] = [];
  collections: CollectionDef[] = [...BUILT_IN_COLLECTIONS];

  constructor() {
    for (const d of [...MY_FIRST_ROOM, ...BLOCK_STUDIO, ...CHRISTMAS, ...SNOWVIEW_INN, ...SHEEP_NEW_YEAR]) this.add(d);
  }

  private add(d: FurnitureDefinition) {
    if (!this.map.has(d.id)) this.ordered.push(d);
    else this.ordered = this.ordered.map((x) => (x.id === d.id ? d : x));
    this.map.set(d.id, d);
  }

  /** Loads user-made definitions (FURNITURE LAB, stage 3). Invalid records are skipped. */
  async loadCustom() {
    try {
      for (const d of await furnitureRepo.list()) {
        if (d && typeof d.id === 'string' && d.footprint && d.art) this.add(d);
      }
    } catch (e) {
      console.warn('custom furniture unavailable', e);
    }
  }

  get(id: string) {
    return this.map.get(id);
  }

  list(): FurnitureDefinition[] {
    return this.ordered;
  }

  collection(id: string) {
    return this.collections.find((c) => c.id === id);
  }
}
