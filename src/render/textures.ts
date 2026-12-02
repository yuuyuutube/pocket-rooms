/**
 * Furniture texture cache. One texture per (definition, variant, rotation, resolution),
 * shared by every instance (instances never duplicate image data).
 * Keeps an alpha mask per texture for pixel-accurate picking.
 */
import { Texture } from 'pixi.js';
import { renderModel } from '../art/models';
import type { FurnitureDefinition, Rotation } from '../model/types';
import { assetUrl } from '../data/assets';
import { frameParams } from '../art/motion';

export interface SpriteArt {
  texture: Texture;
  /** Size in world px. */
  width: number;
  height: number;
  /** Anchor (footprint centre at base) in world px from the top-left. */
  anchorX: number;
  anchorY: number;
  /** Alpha mask at `maskScale` px per world px. */
  mask: Uint8Array;
  maskW: number;
  maskH: number;
  maskScale: number;
  flipX: boolean;
}

export function variantParams(def: FurnitureDefinition, variant?: string): Record<string, string> {
  const v = def.variants.find((x) => x.id === variant) ?? def.variants[0];
  return v?.params ?? {};
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image load failed'));
    img.src = src;
  });
}

export class TextureStore {
  private cache = new Map<string, SpriteArt>();
  private pending = new Map<string, Promise<SpriteArt | undefined>>();
  private lastUsed = new Map<string, number>();

  key(def: FurnitureDefinition, variant: string | undefined, rot: Rotation, res: number, frame = 0) {
    return `${def.id}@${def.updatedAt}|${variant ?? ''}|${rot}|${res}|${def.animation ? frame : 0}`;
  }

  get(def: FurnitureDefinition, variant: string | undefined, rot: Rotation, res: number, frame = 0): SpriteArt | undefined {
    const k = this.key(def, variant, rot, res, frame);
    const hit = this.cache.get(k);
    if (hit) this.lastUsed.set(k, performance.now());
    return hit;
  }

  /** Ensures the texture exists; resolves when ready (undefined on failure). */
  load(def: FurnitureDefinition, variant: string | undefined, rot: Rotation, res: number, frame = 0): Promise<SpriteArt | undefined> {
    const k = this.key(def, variant, rot, res, frame);
    const hit = this.cache.get(k);
    if (hit) return Promise.resolve(hit);
    const p = this.pending.get(k);
    if (p) return p;
    const job = this.create(def, variant, rot, res, frame)
      .then((art) => {
        if (art) {
          this.cache.set(k, art);
          this.lastUsed.set(k, performance.now());
        }
        return art;
      })
      .catch((e) => {
        console.warn('texture failed', def.id, e);
        return undefined;
      })
      .finally(() => this.pending.delete(k));
    this.pending.set(k, job);
    return job;
  }

  private async create(def: FurnitureDefinition, variant: string | undefined, rot: Rotation, res: number, frame: number): Promise<SpriteArt | undefined> {
    let src: string;
    let w: number, h: number, ax: number, ay: number;
    let flipX = false;
    let scale = 1;
    if (def.art.kind === 'procedural') {
      const art = renderModel(def.art.model, frameParams(variantParams(def, variant), def.animation, frame), rot);
      src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(art.svg);
      w = art.width; h = art.height; ax = art.anchorX; ay = art.anchorY;
    } else {
      let view = def.art.views[rot];
      if (view?.mirrorOf !== undefined) {
        const base = def.art.views[view.mirrorOf];
        if (!base) return undefined;
        flipX = true;
        view = { ...base, anchor: view.anchor ?? base.anchor, scale: view.scale ?? base.scale };
      }
      if (!view?.assetId) return undefined;
      const url = await assetUrl(view.assetId);
      if (!url) return undefined;
      const img = await loadImage(url);
      scale = view.scale;
      w = img.naturalWidth * scale; h = img.naturalHeight * scale;
      ax = flipX ? (img.naturalWidth - view.anchor.x) * scale : view.anchor.x * scale;
      ay = view.anchor.y * scale;
      src = url;
    }
    const img = await loadImage(src);
    const cw = Math.max(1, Math.ceil(w * res));
    const ch = Math.max(1, Math.ceil(h * res));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    if (flipX) {
      ctx.translate(cw, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(img, 0, 0, cw, ch);
    // Alpha mask at 1 px per world px is plenty for picking.
    const ms = 1;
    const mw = Math.max(1, Math.ceil(w * ms));
    const mh = Math.max(1, Math.ceil(h * ms));
    const mcan = document.createElement('canvas');
    mcan.width = mw;
    mcan.height = mh;
    const mctx = mcan.getContext('2d', { willReadFrequently: true })!;
    mctx.drawImage(canvas, 0, 0, mw, mh);
    const data = mctx.getImageData(0, 0, mw, mh).data;
    const mask = new Uint8Array(mw * mh);
    for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3];
    const texture = Texture.from(canvas);
    texture.source.scaleMode = 'linear';
    return { texture, width: w, height: h, anchorX: ax, anchorY: ay, mask, maskW: mw, maskH: mh, maskScale: ms, flipX: false };
  }

  /** Drops textures not used for `idleMs` (and never the ones in `keep`). */
  prune(idleMs: number, keep: Set<string>) {
    const now = performance.now();
    for (const [k, t] of this.lastUsed) {
      if (keep.has(k) || now - t < idleMs) continue;
      const art = this.cache.get(k);
      art?.texture.destroy(true);
      this.cache.delete(k);
      this.lastUsed.delete(k);
    }
  }
}

/** Inventory thumbnails: plain SVG data URLs (crisp at any size, lazily created). */
const thumbCache = new Map<string, string>();
export function thumbnailUrl(def: FurnitureDefinition, variant?: string, rot: Rotation = 0): string | undefined {
  if (def.art.kind !== 'procedural') return undefined;
  const k = `${def.id}@${def.updatedAt}|${variant ?? ''}|${rot}`;
  let url = thumbCache.get(k);
  if (!url) {
    const art = renderModel(def.art.model, variantParams(def, variant), rot);
    url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(art.svg);
    thumbCache.set(k, url);
  }
  return url;
}
