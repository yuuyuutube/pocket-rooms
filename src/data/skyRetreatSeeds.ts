import { SKY_RETREATS } from '../content/rooms/skyRetreats';
import { db } from './db';

/** Deliver the two new examples once, atomically with the existing sample-batch marker. */
export async function installSkyRetreats() {
  const database = await db(), tx = database.transaction(['rooms', 'kv'], 'readwrite');
  try {
    const rooms = tx.objectStore('rooms'), settings = tx.objectStore('kv');
    const level = (await settings.get('seedLevel') as number | undefined) ?? 1;
    if (level >= 3) { await tx.done; return; }
    const current = await rooms.getAll();
    // Keep the requested cloud/court order for both MY WORLD's newest-first sorts.
    const latest = current.reduce((at, r) => Math.max(at, r.createdAt, r.updatedAt), Date.now());
    for (const [i, { id, name, make }] of SKY_RETREATS.entries()) {
      const at = latest + SKY_RETREATS.length - i;
      await rooms.add({ ...make(), createdAt: at, updatedAt: at, categoryId: 'cat-lab', tags: ['空中樓閣', '範例'],
        origin: { kind: 'template', from: id, name, at } });
    }
    await settings.put(3, 'seedLevel');
    await tx.done;
  } catch (error) {
    try { tx.abort(); } catch { /* A failed request may already have aborted the transaction. */ }
    await tx.done.catch(() => {});
    throw error;
  }
}
