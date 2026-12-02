import { thumbnailUrl } from '../render/textures';
import { materialPreview, type FloorMaterial, type WallMaterial } from '../art/materials';
import type { FurnitureDefinition, Rotation } from '../model/types';

const furn = new Map<string, string | undefined>();
const mats = new Map<string, string>();

/** Cached inventory thumbnails (definition art rendered as SVG data URLs). */
export function furnitureThumb(def: FurnitureDefinition, variant?: string, rot: Rotation = 0): string | undefined {
  const k = `${def.id}@${def.updatedAt}|${variant ?? ''}|${rot}`;
  if (!furn.has(k)) furn.set(k, thumbnailUrl(def, variant ?? def.variants[0]?.id, rot));
  return furn.get(k);
}

export function materialThumb(m: FloorMaterial | WallMaterial): string {
  const k = `${m.kind}:${m.id}`;
  let u = mats.get(k);
  if (!u) {
    u = materialPreview(m, 96);
    mats.set(k, u);
  }
  return u;
}
