import { capturePhoto } from '../render/photo';
import { kvSet } from '../data/db';
import type { Studio } from '../studio/studio';

/** Small automatic room preview for the room list (used when no cover was chosen). */
export function captureAutoThumb(studio: Studio) {
  const room = studio.state.room;
  if (studio.frozen || studio.state.sandbox) return;
  void (async () => {
    try {
      const canvas = await capturePhoto(studio.scene, { scale: 0.3, crop: 'auto', background: room.environmentSettings.background, maxEdge: 360 });
      if (!canvas || studio.frozen) return;
      await kvSet(`thumb:${room.id}`, canvas.toDataURL('image/webp', 0.8));
    } catch (e) {
      console.warn('thumbnail failed', e);
    }
  })();
}
