import { useEffect, useState } from 'preact/hooks';
import { thumbnailUrl } from '../render/textures';
import { resolveImageView } from '../art/furnitureArt';
import { assetUrl } from '../data/assets';
import { materialPreview, type FloorMaterial, type WallMaterial } from '../art/materials';
import type { FurnitureDefinition, Rotation } from '../model/types';

const furn = new Map<string, string | undefined>();
const mats = new Map<string, string>();

const key = (def: FurnitureDefinition, variant: string | undefined, rot: Rotation, size = THUMB) => `${def.id}@${def.updatedAt}|${variant ?? ''}|${rot}${size === THUMB ? '' : `|${size}`}`;

/** Cached inventory thumbnails for procedural art (SVG data URLs, synchronous). */
export function furnitureThumb(def: FurnitureDefinition, variant?: string, rot: Rotation = 0): string | undefined {
  const k = key(def, variant, rot);
  if (!furn.has(k)) furn.set(k, thumbnailUrl(def, variant ?? def.variants[0]?.id, rot));
  return furn.get(k);
}

/** Image furniture thumbnails: one small PNG per (definition version, variant, rotation). */
const imageThumbs = new Map<string, Promise<string | undefined>>();
/** Latest thumbnail key per definition, so an edited definition releases its old thumbnail. */
const latest = new Map<string, { k: string; url?: string }>();
const THUMB = 160;

function loadImg(src: string) {
  return new Promise<HTMLImageElement>((ok, fail) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => fail(new Error('thumb image failed'));
    i.src = src;
  });
}

export function imageThumb(def: FurnitureDefinition, variant?: string, rot?: Rotation, size = THUMB): Promise<string | undefined> {
  const r = rot ?? def.availableRotations[0] ?? 0;
  const k = key(def, variant, r, size);
  let p = imageThumbs.get(k);
  if (p) return p;
  p = (async () => {
    const found = resolveImageView(def, variant ?? def.variants[0]?.id, r);
    if (!found) return undefined;
    const src = await assetUrl(found.view.assetId!);
    if (!src) return undefined;
    const img = await loadImg(src);
    const s = Math.min(1, size / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * s));
    c.height = Math.max(1, Math.round(img.naturalHeight * s));
    const ctx = c.getContext('2d')!;
    if (found.flipX) { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
    if (!blob) return undefined;
    const url = URL.createObjectURL(blob);
    if (!variant && rot === undefined && size === THUMB) {
      const prev = latest.get(def.id);
      if (prev && prev.k !== k && prev.url) {
        URL.revokeObjectURL(prev.url);
        imageThumbs.delete(prev.k);
      }
      latest.set(def.id, { k, url });
    }
    return url;
  })().catch(() => undefined);
  imageThumbs.set(k, p);
  return p;
}

const nearest = (def: FurnitureDefinition, r: Rotation): Rotation => (def.availableRotations.includes(r) ? r : def.availableRotations[0] ?? 0);

/** Thumbnail for any definition: synchronous for procedural art, loaded lazily for images. */
export function useFurnitureThumb(def: FurnitureDefinition, variant?: string, rot?: Rotation, size?: number): string | undefined {
  const sync = def.art.kind === 'image' ? undefined : furnitureThumb(def, variant, rot);
  const [url, setUrl] = useState<string | undefined>(sync);
  useEffect(() => {
    if (def.art.kind !== 'image') { setUrl(furnitureThumb(def, variant, rot)); return; }
    let live = true;
    void imageThumb(def, variant, rot === undefined ? undefined : nearest(def, rot), size).then((u) => live && setUrl(u));
    return () => { live = false; };
  }, [def.id, def.updatedAt, variant, rot, size]);
  return sync ?? url;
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

/** Drops a cached material preview (a custom material was edited). */
export function forgetMaterialThumb(m: { kind: string; id: string }) {
  mats.delete(`${m.kind}:${m.id}`);
}
