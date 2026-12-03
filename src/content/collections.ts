import type { CollectionDef } from '../model/types';

const day = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 3);

/** Built-in series. New series add an entry here (or are created by the user later). */
export const BUILT_IN_COLLECTIONS: CollectionDef[] = [
  {
    id: 'my-first-room', name: '我的第一個房間', subtitle: 'MY FIRST ROOM', color: '#f2788f', builtIn: true,
    description: '奶油色木頭、圓角沙發和小盆栽。一個人的小房間從這裡開始。', releasedAt: day(2026, 11, 20), version: '1.0',
  },
  {
    id: 'block-studio', name: '積木工作室', subtitle: 'BLOCK STUDIO', color: '#6db9de', builtIn: true,
    description: '方塊、薄板、斜坡與柱子。疊高、懸空、拼成樓梯和屋頂的建築零件。', releasedAt: day(2026, 11, 26), version: '1.0',
  },
  {
    id: 'warm-christmas', name: '暖木聖誕小屋', subtitle: 'WARM CHRISTMAS', color: '#387c64', builtIn: true,
    description: '壁爐、聖誕樹、熱可可與雪景窗。木頭小屋裡的冬夜。', releasedAt: day(2026, 12, 1), version: '1.0',
  },
  {
    id: 'snowview-inn', name: '雪見溫泉旅館', subtitle: '雪見の湯宿', color: '#b95466', builtIn: true,
    description: '以冬日雪景、木造旅館、露天風呂與溫暖和室為主題的家具系列。', releasedAt: day(2026, 12, 2), version: '1.0',
  },
  {
    id: 'sheep-new-year', name: '綿羊迎春・福氣小町', subtitle: 'HAPPY NEW YEAR', color: '#cb594d', builtIn: true,
    description: '鏡餅、門松、羽子板與綿羊。熱熱鬧鬧迎接新年的小町街角。', releasedAt: day(2026, 12, 2), version: '1.0',
  },
];

/** Default series for the player's own furniture. */
export const USER_SERIES: CollectionDef = { id: 'user', name: '我的家具', color: '#f2788f', builtIn: false };
