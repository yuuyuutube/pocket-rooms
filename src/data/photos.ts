/**
 * PHOTO ALBUM storage (STAGE 4.5): IndexedDB store `photos` + the picture and its preview in
 * `assets`. Only photos the player saves are kept (previews never are); every photo owns its
 * two assets, so deleting it frees exactly that space and covers made from it (separate small
 * copies) stay.
 */
import { db } from './db';
import { release } from './assets';
import { newId } from '../model/room';
import { sanitizePhoto, type PhotoRecord, type PhotoSettings } from '../model/photo';

/** One saved picture may be larger than other images (high resolution PNG). */
export const PHOTO_MAX_BYTES = 48 * 1024 * 1024;

const listeners = new Set<() => void>();
export function onPhotosChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const changed = () => { for (const fn of [...listeners]) fn(); };

export interface NewPhoto {
  name: string;
  image: Blob;
  thumb: Blob;
  width: number;
  height: number;
  room?: { id: string; name: string };
  settings: PhotoSettings;
  tags?: string[];
}

export const photosRepo = {
  /** Newest first. */
  async list(): Promise<PhotoRecord[]> {
    const all = await (await db()).getAll('photos');
    return all.map((p) => sanitizePhoto(p)).filter((p): p is PhotoRecord => !!p).sort((a, b) => b.createdAt - a.createdAt);
  },
  async get(id: string): Promise<PhotoRecord | undefined> {
    const p = await (await db()).get('photos', id);
    return p ? sanitizePhoto(p) : undefined;
  },
  /** Stores the picture, its preview and the record in one transaction. */
  async save(p: NewPhoto): Promise<PhotoRecord> {
    if (p.image.size > PHOTO_MAX_BYTES) throw new Error(`照片太大（${Math.ceil(p.image.size / 1048576)} MB），請降低解析度`);
    const now = Date.now();
    const image = newId('photo-img');
    const thumb = newId('photo-thumb');
    const rec = sanitizePhoto({
      id: newId('photo'), name: p.name, tags: p.tags ?? [], createdAt: now, image, thumb, width: p.width, height: p.height,
      bytes: p.image.size + p.thumb.size, type: p.image.type, room: p.room, settings: p.settings,
    })!;
    const tx = (await db()).transaction(['photos', 'assets'], 'readwrite');
    await Promise.all([
      tx.objectStore('assets').put({ id: image, blob: p.image, type: p.image.type, createdAt: now }),
      tx.objectStore('assets').put({ id: thumb, blob: p.thumb, type: p.thumb.type, createdAt: now }),
      tx.objectStore('photos').put(rec),
      tx.done,
    ]);
    changed();
    return rec;
  },
  async patch(id: string, patch: Partial<Pick<PhotoRecord, 'name' | 'tags'>>): Promise<PhotoRecord | undefined> {
    const cur = await this.get(id);
    if (!cur) return undefined;
    const next = sanitizePhoto({ ...cur, ...patch })!;
    await (await db()).put('photos', next);
    changed();
    return next;
  },
  /** Deletes photos with their own picture and preview (one transaction). */
  async delete(ids: string[]) {
    const d = await db();
    const recs = (await Promise.all(ids.map((id) => d.get('photos', id)))).filter(Boolean).map((p) => sanitizePhoto(p)).filter((p): p is PhotoRecord => !!p);
    const tx = d.transaction(['photos', 'assets'], 'readwrite');
    await Promise.all([
      ...recs.flatMap((p) => [tx.objectStore('photos').delete(p.id), tx.objectStore('assets').delete(p.image), tx.objectStore('assets').delete(p.thumb)]),
      tx.done,
    ]);
    for (const p of recs) { release(p.image); release(p.thumb); }
    changed();
  },
  async usage(): Promise<{ count: number; bytes: number }> {
    const all = await this.list();
    return { count: all.length, bytes: all.reduce((s, p) => s + p.bytes, 0) };
  },
};
