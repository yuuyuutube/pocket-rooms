/**
 * Browser side of image handling: checks, decoding and encoding. Decoded originals are kept
 * in a small LRU so re-processing never re-reads IndexedDB or re-decodes.
 */
import { IMAGE_TYPES, MAX_ASSET_BYTES, getAsset, putAssetDedup } from '../data/assets';
import { LIMITS } from '../model/furnitureSchema';
import { imageHeader, type Rgba } from './imageOps';

export class ImageImportError extends Error {}

/** Validates and stores an uploaded file. Returns the asset id of the untouched original. */
export async function importImageFile(file: Blob & { name?: string }): Promise<{ assetId: string; w: number; h: number; type: string; size: number }> {
  const name = file.name ?? '';
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(name)) throw new ImageImportError('SVG 可能含有程式碼，為了安全不接受；請轉成 PNG 或 WebP');
  if (file.size > MAX_ASSET_BYTES) throw new ImageImportError(`檔案 ${(file.size / 1048576).toFixed(1)}MB，超過上限 12MB`);
  const head = imageHeader(new Uint8Array(await file.slice(0, 65536).arrayBuffer()));
  if (!head || !IMAGE_TYPES.includes(head.type)) throw new ImageImportError('只接受 PNG、WebP（或需要去背的 JPEG）');
  if (head.w > LIMITS.imageSide || head.h > LIMITS.imageSide) throw new ImageImportError(`圖片 ${head.w}×${head.h}，最長邊上限 ${LIMITS.imageSide}px`);
  if (head.w < 1 || head.h < 1) throw new ImageImportError('圖片尺寸不正確');
  // normalise the MIME type from the bytes (file.type can be empty or wrong)
  const blob = file.type === head.type ? file : new Blob([await file.arrayBuffer()], { type: head.type });
  const rgba = await decode(blob); // proves it really decodes before anything is saved
  const assetId = await putAssetDedup(blob);
  cache(assetId, rgba);
  return { assetId, w: head.w, h: head.h, type: head.type, size: file.size };
}

export async function decode(blob: Blob): Promise<Rgba> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  } catch {
    throw new ImageImportError('圖片無法解碼（檔案可能損壞）');
  }
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const d = ctx.getImageData(0, 0, c.width, c.height);
  return { w: d.width, h: d.height, data: d.data };
}

export function toCanvas(img: Rgba): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.w;
  c.height = img.h;
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.w, img.h), 0, 0);
  return c;
}

export async function encodePng(img: Rgba): Promise<Blob> {
  const blob = await new Promise<Blob | null>((ok) => toCanvas(img).toBlob(ok, 'image/png'));
  if (!blob) throw new ImageImportError('無法輸出 PNG');
  return blob;
}

/** Stores a processed image (deduplicated). */
export async function storeProcessed(img: Rgba): Promise<string> {
  return putAssetDedup(await encodePng(img));
}

// ---- decoded originals (LRU, by asset id)
const decoded = new Map<string, Rgba>();
const MAX_CACHED = 8;

function cache(id: string, img: Rgba) {
  decoded.delete(id);
  decoded.set(id, img);
  while (decoded.size > MAX_CACHED) decoded.delete(decoded.keys().next().value!);
}

export async function originalPixels(assetId: string): Promise<Rgba> {
  const hit = decoded.get(assetId);
  if (hit) { cache(assetId, hit); return hit; }
  const blob = await getAsset(assetId);
  if (!blob) throw new ImageImportError(`找不到原始圖片 ${assetId}`);
  const img = await decode(blob);
  cache(assetId, img);
  return img;
}

/** Frees decoded pixels (called when the lab closes). */
export function releaseDecoded() {
  decoded.clear();
}
