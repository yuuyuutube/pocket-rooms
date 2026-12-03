/** Small shared pieces of MY WORLD (room list, room sheet, new room sheet). */
import { ENGINE } from '../../engine/config';
import * as I from '../icons';
import type { RoomCategory } from '../../data/roomCategories';
import type { RoomOrigin } from '../../model/types';

export const CATEGORY_ICON: Record<string, string> = {
  home: I.mdiHomeOutline, store: I.mdiStorefrontOutline, food: I.mdiSilverwareForkKnife, tree: I.mdiTree,
  brush: I.mdiPaletteOutline, gallery: I.mdiImageFrame, cube: I.mdiCubeOutline, star: I.mdiStarOutline,
  heart: I.mdiHeartOutline, snow: I.mdiSnowflake, music: I.mdiMusicNote, flask: I.mdiFlaskOutline,
};
export const CATEGORY_ICON_LABEL: Record<string, string> = {
  home: '住家', store: '商店', food: '餐飲', tree: '戶外', brush: '創作', gallery: '展覽',
  cube: '積木', star: '星星', heart: '愛心', snow: '雪', music: '音樂', flask: '實驗',
};
export const categoryIcon = (c?: Pick<RoomCategory, 'icon'>) => CATEGORY_ICON[c?.icon ?? 'star'] ?? I.mdiStarOutline;

export function SizeGlyph({ w, d, size = 26 }: { w: number; d: number; size?: number }) {
  const k = size / ENGINE.maxRoomSize * 2;
  const a = w * k, b = d * k;
  const pts = `${b} 0 ${a + b} ${a / 2} ${a} ${(a + b) / 2} 0 ${b / 2}`;
  // iso diamond proportional to the room size
  return (
    <svg width={a + b + 2} height={(a + b) / 2 + 2} viewBox={`-1 -1 ${a + b + 2} ${(a + b) / 2 + 2}`} aria-hidden="true">
      <polygon points={pts} fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
    </svg>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');
export function formatDate(t: number, withTime = false): string {
  const d = new Date(t);
  const day = `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
  return withTime ? `${day} ${pad(d.getHours())}:${pad(d.getMinutes())}` : day;
}

export function originText(o: RoomOrigin): string {
  const n = o.name ? `「${o.name}」` : '';
  switch (o.kind) {
    case 'duplicate': return `複製自${n}`;
    case 'snapshot': return `由${n}的快照建立`;
    case 'template': return `由範例${n}建立`;
    case 'pack': return `來自家具包${n}`;
    default: return `匯入${n}`;
  }
}
