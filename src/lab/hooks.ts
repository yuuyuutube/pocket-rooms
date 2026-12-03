/**
 * Lab extension points filled by later STAGE 3 parts (test room, edit safety, import / export,
 * custom materials). Kept in one place so LabApp stays a layout component.
 */
import { h } from 'preact';
import type { Studio } from '../studio/studio';
import type { CustomMaterial, FurnitureDefinition } from '../model/types';
import type { FurnitureCatalog } from '../data/catalog';
import type { Work } from './labStore';
import { getAsset } from '../data/assets';
import { Icon } from '../ui/components/controls';
import { dialogs, toast } from '../ui/components/overlays';
import { mdiImageOutline } from '@mdi/js';

export const LabHooks = {
  /** Returns false to cancel, true to publish as is, or a replacement definition. */
  async beforePublish(_studio: Studio, _def: FurnitureDefinition, publishedId?: string): Promise<boolean | FurnitureDefinition> {
    if (!publishedId) return true;
    return dialogs.confirm({ message: '更新已發布的家具？使用中的房間會立即套用新的設定', ok: '更新' });
  },
  async publishMaterial(catalog: FurnitureCatalog, m: CustomMaterial) {
    const blob = await getAsset(m.assetId);
    if (!blob) throw new Error('material image missing');
    await catalog.publishMaterial(m, blob);
  },
  testRoom(_studio: Studio, _def: FurnitureDefinition, _closeLab: () => void) {
    toast('測試室尚未開放');
  },
  ExportButton(_p: { work: Work }) {
    return null;
  },
  ImportButton(_p: { studio: Studio; onDone: (w?: Work) => void }) {
    return null;
  },
  MaterialPreview(_p: { mat: CustomMaterial; onPick: () => void }) {
    return h('div', { class: 'lab-welcome' }, h(Icon, { path: mdiImageOutline, size: 56 }));
  },
  MaterialThumb(_p: { mat: CustomMaterial }) {
    return h(Icon, { path: mdiImageOutline, size: 22 });
  },
};
