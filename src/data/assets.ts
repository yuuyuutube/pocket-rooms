import { db } from './db';
import { newId } from '../model/room';

const urls = new Map<string, string>();

export const MAX_ASSET_BYTES = 12 * 1024 * 1024;
export const IMAGE_TYPES = ['image/png', 'image/webp', 'image/jpeg'];

export async function putAsset(blob: Blob, id = newId('asset')): Promise<string> {
  if (!IMAGE_TYPES.includes(blob.type)) throw new Error('unsupported image type');
  if (blob.size > MAX_ASSET_BYTES) throw new Error('image too large');
  await (await db()).put('assets', { id, blob, type: blob.type, createdAt: Date.now() });
  const old = urls.get(id);
  if (old) URL.revokeObjectURL(old);
  urls.delete(id);
  return id;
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
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  return url;
}

export async function deleteAsset(id: string) {
  await (await db()).delete('assets', id);
  const u = urls.get(id);
  if (u) URL.revokeObjectURL(u);
  urls.delete(id);
}
