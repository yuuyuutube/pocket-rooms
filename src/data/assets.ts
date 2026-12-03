/**
 * Image assets (IndexedDB blobs). Lab images are content addressed: the id is a hash of the
 * bytes, so the same picture is stored once no matter how often it is imported or placed.
 * Object URLs are cached per asset and revoked when the asset changes or is released.
 */
import { db } from './db';
import { newId } from '../model/room';

const urls = new Map<string, string>();

export const MAX_ASSET_BYTES = 12 * 1024 * 1024;
export const IMAGE_TYPES = ['image/png', 'image/webp', 'image/jpeg'];

export async function putAsset(blob: Blob, id = newId('asset')): Promise<string> {
  if (!IMAGE_TYPES.includes(blob.type)) throw new Error('unsupported image type');
  if (blob.size > MAX_ASSET_BYTES) throw new Error('image too large');
  await (await db()).put('assets', { id, blob, type: blob.type, createdAt: Date.now() });
  release(id);
  return id;
}

/** SHA-256 based id (`img-` + 32 hex chars). */
export async function contentId(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
  return 'img-' + [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Stores a blob once: identical bytes always map to the same id and are never written twice. */
export async function putAssetDedup(blob: Blob): Promise<string> {
  if (!IMAGE_TYPES.includes(blob.type)) throw new Error('unsupported image type');
  if (blob.size > MAX_ASSET_BYTES) throw new Error('image too large');
  const id = await contentId(blob);
  const d = await db();
  if (!(await d.getKey('assets', id))) await d.put('assets', { id, blob, type: blob.type, createdAt: Date.now() });
  return id;
}

export async function hasAsset(id: string): Promise<boolean> {
  return !!(await (await db()).getKey('assets', id));
}

export async function getAsset(id: string): Promise<Blob | undefined> {
  return (await (await db()).get('assets', id))?.blob;
}

/** Object URL for an asset, cached for the session. */
export async function assetUrl(id: string): Promise<string | undefined> {
  const hit = urls.get(id);
  if (hit) return hit;
  const blob = await getAsset(id);
  if (!blob) return undefined;
  const again = urls.get(id);
  if (again) return again;
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  return url;
}

/** Revokes the cached object URL of an asset (the blob stays stored). */
export function release(id: string) {
  const u = urls.get(id);
  if (u) URL.revokeObjectURL(u);
  urls.delete(id);
}

export async function deleteAsset(id: string) {
  await (await db()).delete('assets', id);
  release(id);
}

export async function allAssetIds(): Promise<string[]> {
  return (await (await db()).getAllKeys('assets')) as string[];
}
