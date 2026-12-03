/**
 * Lab work items: type presets, default alignment and draft helpers (no DOM).
 */
import { ENGINE, HALF_H, HALF_W } from '../engine/config';
import { rotatedSize } from '../engine/geometry';
import { newId } from '../model/room';
import type { CategoryId, CustomMaterial, FurnitureDefinition, ImageView, Rotation, VariantDef } from '../model/types';
import { FURNITURE_SCHEMA_VERSION } from '../model/types';
import { BLOCK_VARIANTS } from '../content/furniture/block-studio';
import type { Rect } from './imageOps';

export type PresetId = 'ground' | 'tabletop' | 'wall' | 'rug' | 'block' | 'plate' | 'deco' | 'floor' | 'wallpaper';

export const USER_SERIES = { id: 'user', name: '我的家具', color: '#f2788f', builtIn: false };

export const PRESETS: Array<{ id: PresetId; name: string }> = [
  { id: 'ground', name: '地面家具' },
  { id: 'tabletop', name: '桌面小物' },
  { id: 'wall', name: '壁掛家具' },
  { id: 'rug', name: '地毯' },
  { id: 'block', name: '積木' },
  { id: 'plate', name: '薄板' },
  { id: 'deco', name: '自由空間裝飾' },
  { id: 'floor', name: '地板' },
  { id: 'wallpaper', name: '壁紙' },
];

export const CATEGORY_NAMES: Record<CategoryId, string> = {
  table: '桌椅', sofa: '沙發', bed: '床具', storage: '收納', plant: '植物', light: '燈具',
  food: '食物與飲料', appliance: '電器', small: '小物', wall: '壁掛', rug: '地毯', block: '積木',
};

/** A fresh furniture definition for a preset (never published as is: it has no art yet). */
export function newFurniture(preset: Exclude<PresetId, 'floor' | 'wallpaper'>, now = Date.now()): FurnitureDefinition {
  const base: FurnitureDefinition = {
    id: newId('lab'), schemaVersion: FURNITURE_SCHEMA_VERSION, name: '新家具', category: 'small', collectionId: USER_SERIES.id,
    tags: [], art: { kind: 'image', views: {} }, footprint: { w: 1, d: 1 }, height: 1, availableRotations: [0],
    placementType: 'floor', collisionType: 'solid', stackTags: [], surfaces: [], variants: [], animation: null,
    interactionPoints: [], createdAt: now, updatedAt: now,
  };
  switch (preset) {
    case 'ground': return { ...base, category: 'table' };
    case 'tabletop': return { ...base, name: '新小物', category: 'small', footprint: { w: 0.375, d: 0.375 }, height: 0.4, stackTags: ['small'], placementModes: ['ground', 'surface'] };
    case 'wall': return { ...base, name: '新壁掛', category: 'wall', placementType: 'wall', footprint: { w: 1, d: 0.125 }, height: 1, wallElevation: 1.25 };
    case 'rug': return { ...base, name: '新地毯', category: 'rug', placementType: 'rug', collisionType: 'rug', footprint: { w: 2, d: 1 }, height: 0.03 };
    case 'deco': return { ...base, name: '新裝飾', category: 'small', footprint: { w: 0.5, d: 0.5 }, height: 0.5, placementModes: ['spatial'], shadow: false };
    case 'block':
    case 'plate': {
      const [w, d, h] = preset === 'block' ? [1, 1, 1] : [2, 2, 0.125];
      return partShape({
        ...base, name: preset === 'block' ? '新積木' : '新薄板', category: 'block', art: { kind: 'part' },
        tags: ['積木', 'block'], variants: BLOCK_VARIANTS.slice(0, 4).map((v) => ({ ...v, params: { ...v.params } })),
        placementModes: ['spatial'], standable: true, jumpable: true,
      }, w, d, h);
    }
  }
}

/** Building parts: one size drives art, collision, top surface and walkable surface. */
export function partShape(def: FurnitureDefinition, w: number, d: number, h: number): FurnitureDefinition {
  const full = { x0: 0, y0: 0, x1: w, y1: d };
  return {
    ...def, footprint: { w, d }, height: h,
    availableRotations: w === d ? [0] : [0, 1],
    surfaces: [{ id: 'top', kind: 'ground', rect: full, z: h, accepts: [] }],
    collisionVolumes: [{ ...full, z0: 0, z1: h }],
    walkableSurfaces: [{ id: 'top', rect: full, z: h }],
  };
}

export function newMaterial(kind: 'floor' | 'wallpaper', now = Date.now()): CustomMaterial {
  return {
    id: newId('mat'), kind, name: kind === 'floor' ? '新地板' : '新壁紙', swatch: '#e8d8c8', custom: true,
    schemaVersion: FURNITURE_SCHEMA_VERSION, assetId: '', repeat: 1, mode: 'flat', ...(kind === 'wallpaper' ? { fit: 'repeat' as const } : {}),
    collectionId: USER_SERIES.id, tags: [], createdAt: now, updatedAt: now,
  };
}

/**
 * One-click alignment: scales the visible part so it spans the footprint's projected width,
 * and puts the anchor so the lowest visible pixel touches the footprint's front corner.
 */
export function defaultAlignment(content: Rect, def: FurnitureDefinition, rot: Rotation): { anchor: { x: number; y: number }; scale: number } {
  const s = rotatedSize(def.footprint.w, def.footprint.d, rot);
  const worldW = (s.w + s.d) * HALF_W;
  const scale = Math.min(8, Math.max(0.05, Math.round((worldW / content.w) * 1000) / 1000));
  const frontDrop = ((s.w + s.d) / 2) * HALF_H; // footprint centre -> front corner, world px
  return {
    anchor: { x: Math.round((content.x + content.w / 2) * 10) / 10, y: Math.round((content.y + content.h - frontDrop / scale) * 10) / 10 },
    scale,
  };
}

/** Views of one variant (the definition's own views when the variant has none). */
export function viewsOf(def: FurnitureDefinition, variant?: string): Partial<Record<Rotation, ImageView>> {
  if (def.art.kind !== 'image') return {};
  const v = def.variants.find((x) => x.id === variant);
  return v?.views ?? def.art.views;
}

/** Writes one view (variant aware) and keeps availableRotations honest. */
export function setView(def: FurnitureDefinition, rot: Rotation, view: ImageView | undefined, variant?: string): FurnitureDefinition {
  if (def.art.kind !== 'image') return def;
  const v = def.variants.find((x) => x.id === variant);
  if (v?.views) {
    const views = { ...v.views };
    if (view) views[rot] = view; else delete views[rot];
    return { ...def, variants: def.variants.map((x) => (x.id === v.id ? { ...x, views } : x)) };
  }
  const views = { ...def.art.views };
  if (view) views[rot] = view;
  else {
    delete views[rot];
    for (const [k, x] of Object.entries(views)) if (x?.mirrorOf === rot) delete views[Number(k) as Rotation];
  }
  const allowed = def.placementType === 'wall' ? [0, 1] : [0, 1, 2, 3];
  const availableRotations = (Object.keys(views).map(Number) as Rotation[]).filter((r) => allowed.includes(r)).sort();
  return { ...def, art: { kind: 'image', views }, availableRotations: availableRotations.length ? availableRotations : [0] };
}

/** Rotations that have a drawing (or mirror) in the definition's own views. */
export function drawnRotations(def: FurnitureDefinition): Rotation[] {
  if (def.art.kind !== 'image') return def.availableRotations;
  return (Object.keys(def.art.views).map(Number) as Rotation[]).sort();
}

export function newVariant(def: FurnitureDefinition): VariantDef {
  const n = def.variants.length + 1;
  return { id: `v${n}-${Math.random().toString(36).slice(2, 6)}`, name: `配色 ${n}`, swatch: '#f4a7b9', params: {} };
}

/** Height snap helper (avoids float drift at contact faces). */
export function snapHeight(v: number, step: number = ENGINE.subGrid) {
  return Math.round(Math.round(v / step) * step * 1e6) / 1e6;
}
