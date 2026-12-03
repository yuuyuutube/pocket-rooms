/**
 * Paints user made floors / wallpapers from their (flat) image. Patterns continue across
 * tiles and wall segments, so a design larger than one tile repeats without seams.
 */
import type { CustomMaterial } from '../model/types';
import type { FloorMaterial, WallMaterial } from './materials';
import { registerMaterial, unregisterMaterial } from './materials';

type Img = CanvasImageSource & { width: number; height: number };

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Builds the paint function of a custom material for an already decoded image. */
export function customPaint(m: CustomMaterial, img: Img): (FloorMaterial | WallMaterial) & { archived?: boolean } {
  const iw = img.width, ih = img.height;
  if (m.kind === 'floor') {
    return {
      id: m.id, kind: 'floor', name: m.name, swatch: m.swatch, archived: m.archived,
      paint(ctx, s, tx, ty) {
        const pw = m.repeat * s, ph = pw * (ih / iw);
        const ox = -mod(tx * s, pw), oy = -mod(ty * s, ph);
        for (let y = oy; y < s; y += ph) for (let x = ox; x < s; x += pw) ctx.drawImage(img, x, y, pw + 0.5, ph + 0.5);
      },
    };
  }
  return {
    id: m.id, kind: 'wallpaper', name: m.name, swatch: m.swatch, archived: m.archived,
    paint(ctx, w, h, seg) {
      const pw = m.repeat * w;
      const ph = m.fit === 'stretch' ? h : pw * (ih / iw);
      const ox = -mod(seg * w, pw);
      for (let y = 0; y < h; y += ph) for (let x = ox; x < w; x += pw) ctx.drawImage(img, x, y, pw + 0.5, ph + 0.5);
    },
  };
}

const images = new Map<string, Img>();

/** Registers a custom material (decodes its image once; the bitmap is shared by every material using it). */
export async function installCustomMaterial(m: CustomMaterial, blob: Blob) {
  let img = images.get(m.assetId);
  if (!img) {
    img = await createImageBitmap(blob);
    images.set(m.assetId, img);
  }
  registerMaterial(customPaint(m, img));
}

export function uninstallCustomMaterial(id: string) {
  unregisterMaterial(id);
}
