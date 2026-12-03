/**
 * Lab extension points filled by later STAGE 3 parts (test room, edit safety, import / export,
 * custom materials). Kept in one place so LabApp stays a layout component.
 */
import { h } from 'preact';
import type { Studio } from '../studio/studio';
import type { CustomMaterial, FurnitureDefinition } from '../model/types';
import type { FurnitureCatalog } from '../data/catalog';
import { ensureUserSeries, type Work } from './labStore';
import { buildScene, SCENES, type SceneId } from './testRoom';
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
  /** Work to reopen when the lab comes back from the test room. */
  resume: null as null | { draftId: string; publishedId?: string },
  /**
   * Opens the definition in a throwaway Studio room (scenes A–F). The real room is saved and
   * restored afterwards; the sandbox never writes rooms, favourites, recents or covers.
   */
  async testRoom(studio: Studio, def: FurnitureDefinition, work: Work, closeLab: () => Promise<void>) {
    LabHooks.resume = { draftId: work.draftId, publishedId: work.publishedId };
    await closeLab();
    await ensureUserSeries(studio.catalog, def.collectionId);
    const show = async (scene: SceneId) => {
      studio.catalog.setOverlay([def]);
      const r = buildScene(scene, def, studio.catalog);
      await studio.enterSandbox(r.room, [def], scene);
      if (r.testRejected) toast(r.testPlaced ? `${r.testRejected} 件新家具依規則放不下` : '新家具在這個場景依規則放不下');
    };
    studio.sandboxControl = {
      scenes: SCENES,
      switchTo: (id) => void show(id as SceneId),
      back: () => {
        studio.exitSandbox();
        studio.sandboxControl = undefined;
        (studio as Studio & { openLab?: () => void }).openLab?.();
      },
    };
    await show('A');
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
