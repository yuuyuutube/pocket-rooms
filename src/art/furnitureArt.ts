/**
 * Which art a definition paints with (pixi free, shared by the renderer, thumbnails, the lab and tools).
 */
import type { FurnitureDefinition, ImageView, Rotation } from '../model/types';

export function variantParams(def: FurnitureDefinition, variant?: string): Record<string, string> {
  const v = def.variants.find((x) => x.id === variant) ?? def.variants[0];
  return v?.params ?? {};
}

/** Procedural model + params for a definition (building parts get their size from the definition). */
export function proceduralArt(def: FurnitureDefinition, variant?: string): { model: string; params: Record<string, string> } | undefined {
  if (def.art.kind === 'procedural') return { model: def.art.model, params: variantParams(def, variant) };
  if (def.art.kind === 'part') {
    return { model: PART_MODEL, params: { ...variantParams(def, variant), w: String(def.footprint.w), d: String(def.footprint.d), h: String(def.height) } };
  }
  return undefined;
}

/** Model id used by building parts (registered with the block factory). */
export const PART_MODEL = 'lab.part';

/**
 * Image view of a rotation, with mirrors resolved. Variants may carry their own drawings;
 * a rotation missing from the variant falls back to the definition's drawing.
 */
export function resolveImageView(def: FurnitureDefinition, variant: string | undefined, rot: Rotation): { view: ImageView; flipX: boolean } | undefined {
  const art = def.art;
  if (art.kind !== 'image') return undefined;
  const v = def.variants.find((x) => x.id === variant) ?? def.variants[0];
  const pick = (r: Rotation): ImageView | undefined => v?.views?.[r] ?? art.views[r];
  let view = pick(rot);
  let flipX = false;
  if (view?.mirrorOf !== undefined) {
    const base = pick(view.mirrorOf);
    if (!base || base.mirrorOf !== undefined) return undefined;
    flipX = true;
    view = { ...base, anchor: view.anchor ?? base.anchor, scale: view.scale ?? base.scale };
  }
  if (!view?.assetId) return undefined;
  return { view, flipX };
}
