import type { CollectionDef } from '../model/types';

/** Built-in series. New series add an entry here (or are created by the user later). */
export const BUILT_IN_COLLECTIONS: CollectionDef[] = [
  { id: 'my-first-room', name: '我的第一個房間', color: '#f2788f', builtIn: true },
  { id: 'block-studio', name: '積木工作室', color: '#6db9de', builtIn: true },
  { id: 'warm-christmas', name: '暖木聖誕小屋', color: '#387c64', builtIn: true },
  { id: 'snowview-inn', name: '雪見溫泉旅館', color: '#b95466', builtIn: true },
  { id: 'sheep-new-year', name: '綿羊迎春・福氣小町', color: '#cb594d', builtIn: true },
];
