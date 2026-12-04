/** Photo style icons and names (bar, album). */
import type { PhotoStyle } from '../../render/photoLayout';
import * as I from '../icons';

export const STYLE_META: Record<PhotoStyle, { icon: string; label: string }> = {
  plain: { icon: I.mdiImageOutline, label: '純圖片' },
  transparent: { icon: I.mdiCheckerboard, label: '透明背景' },
  miniature: { icon: I.mdiTableFurniture, label: '微縮模型展示' },
  postcard: { icon: I.mdiPostageStamp, label: '明信片' },
  card: { icon: I.mdiCardAccountDetailsOutline, label: '房間收藏卡' },
  catalog: { icon: I.mdiBookOpenPageVariantOutline, label: '家具系列型錄' },
};
