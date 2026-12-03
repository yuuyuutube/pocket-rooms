/**
 * Furniture collection search and advanced filters (STAGE 4.2). Pure functions over the
 * definitions the engine already uses; nothing here is stored.
 */
import type { CategoryId, CollectionDef, FurnitureDefinition } from '../model/types';
import { placementModes } from '../engine/geometry';

export const FURNITURE_CATEGORY_LABEL: Record<CategoryId, string> = {
  table: '桌椅', sofa: '沙發', bed: '床具', storage: '收納', plant: '植物', light: '燈具',
  food: '食物與飲料', appliance: '電器', small: '小物', wall: '壁掛', rug: '地毯', block: '積木',
};

const MODE_LABEL = { ground: '地板', surface: '桌面', wall: '壁掛', spatial: '自由懸空' } as const;

const TRANSPARENT = /玻璃|透明|壓克力|水晶|glass|transparent|acrylic|crystal/i;

/** Distinct drawn rotations (image furniture) or available rotations (generated art). */
export function rotationCount(def: FurnitureDefinition): number {
  if (def.art.kind !== 'image') return def.availableRotations.length;
  const views = new Set(Object.keys(def.art.views));
  for (const v of def.variants) for (const k of Object.keys(v.views ?? {})) views.add(k);
  return Math.max(1, views.size);
}

export type TraitId =
  | 'ground' | 'surface' | 'wall' | 'spatial' | 'block' | 'plate' | 'hasSurface' | 'multiSurface'
  | 'variants' | 'rotations' | 'transparent' | 'animated' | 'functional';

export interface Trait {
  id: TraitId;
  label: string;
  /** Data exists but the game does not run it yet (shown as reserved, never as working). */
  reserved?: boolean;
  test: (d: FurnitureDefinition) => boolean;
}

export const TRAITS: Trait[] = [
  { id: 'ground', label: '可放地板', test: (d) => placementModes(d).includes('ground') },
  { id: 'surface', label: '可放桌面', test: (d) => placementModes(d).includes('surface') },
  { id: 'wall', label: '壁掛', test: (d) => placementModes(d).includes('wall') },
  { id: 'spatial', label: '自由懸空', test: (d) => placementModes(d).includes('spatial') },
  { id: 'block', label: '積木', test: (d) => d.category === 'block' || d.art.kind === 'part' },
  { id: 'plate', label: '薄板', test: (d) => (d.category === 'block' || d.art.kind === 'part') && d.height <= 0.25 },
  { id: 'hasSurface', label: '承載面', test: (d) => d.surfaces.length >= 1 },
  { id: 'multiSurface', label: '多承載面', test: (d) => d.surfaces.length >= 2 },
  { id: 'variants', label: '配色變體', test: (d) => d.variants.length >= 2 },
  { id: 'rotations', label: '多方向', test: (d) => rotationCount(d) >= 2 },
  { id: 'transparent', label: '透明材質', test: (d) => TRANSPARENT.test([...d.tags, ...(d.materialTags ?? [])].join(' ')) },
  { id: 'animated', label: '動態', test: (d) => !!d.animation && d.animation.frames > 1 },
  {
    id: 'functional', label: '功能性', reserved: true,
    test: (d) => !!d.functions?.length || !!d.abilities?.some((a) => a === 'functional' || a === 'interactive'),
  },
];

export interface SearchContext {
  collections: readonly CollectionDef[];
  userTags: (id: string) => readonly string[];
}

/** Everything a search may match: name, series, category, tags, source, size, colours, placement. */
export function searchText(d: FurnitureDefinition, ctx: SearchContext): string {
  const series = ctx.collections.filter((c) => c.id === d.collectionId || c.items?.includes(d.id));
  const { w, d: dd } = d.footprint;
  return [
    d.name, d.description ?? '', ...d.tags, ...ctx.userTags(d.id), FURNITURE_CATEGORY_LABEL[d.category],
    ...series.flatMap((c) => [c.name, c.subtitle ?? '']),
    d.source ?? '', d.creator ?? '',
    `${w}x${dd}`, `${w}×${dd}`, `${w}*${dd}`,
    ...d.variants.map((v) => v.name ?? v.id),
    ...placementModes(d).map((m) => MODE_LABEL[m]),
    ...TRAITS.filter((t) => !t.reserved && t.test(d)).map((t) => t.label),
    ...(d.materialTags ?? []), ...(d.environmentTags ?? []),
  ].join('\n').toLowerCase();
}

/** Every space separated term must appear (AND). */
export function matchesQuery(d: FurnitureDefinition, query: string, ctx: SearchContext): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const hay = searchText(d, ctx);
  return terms.every((t) => hay.includes(t));
}

export function matchesTraits(d: FurnitureDefinition, traits: readonly TraitId[]): boolean {
  return traits.every((id) => TRAITS.find((t) => t.id === id)!.test(d));
}

/**
 * When a definition joined the collection: custom furniture by its creation time, built-in
 * furniture by its series' release date (built-in timestamps are fixed for stable exports).
 */
export function addedAt(d: FurnitureDefinition, builtIn: boolean, collections: readonly CollectionDef[]): number {
  if (!builtIn) return d.createdAt;
  return collections.find((c) => c.id === d.collectionId)?.releasedAt ?? d.createdAt;
}
