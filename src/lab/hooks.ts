/**
 * Lab extension points (test room, edit safety, import / export, custom materials). Kept in
 * one place so LabApp stays a layout component.
 */
import type { Studio } from '../studio/studio';
import type { CustomMaterial, FurnitureDefinition, RoomData } from '../model/types';
import type { FurnitureCatalog } from '../data/catalog';
import { ensureUserSeries, type Work } from './labStore';
import { buildScene, SCENES, type SceneId } from './testRoom';
import { getAsset } from '../data/assets';
import { roomsRepo } from '../data/repo';
import { newId } from '../model/room';
import { dialogs, toast } from '../ui/components/overlays';
import { forgetMaterialThumb } from '../ui/thumbs';
import { MaterialPreview, MaterialThumb } from './LabMaterial';
import { ExportButton, ImportButton } from './LabImport';
import { impactProblems, migrateRoom, roomImpact, structuralChanges, type RoomImpact } from './editSafety';

/**
 * Every saved room and room snapshot, with the open room taken from memory (it may be newer
 * than the save). Snapshots are included so restoring one never brings back broken furniture.
 */
async function allRooms(studio: Studio): Promise<RoomData[]> {
  const cur = studio.state.sandbox ? undefined : studio.state.room;
  const out: RoomData[] = cur ? [cur] : [];
  for (const r of await roomsRepo.allRecords()) if (r.id !== cur?.id) out.push(r);
  return out;
}

export interface PublishPlan {
  def: FurnitureDefinition;
  /** Runs after the definition is published (archive the old version, migrate rooms). */
  after?: () => Promise<void>;
}

export const LabHooks = {
  /**
   * Edit safety (STAGE 3.5). Low risk edits publish directly. Structural edits of furniture
   * used in rooms are checked against every room with the engine's own placement rules;
   * when something would break, the user picks: new version, copy, or update + migrate.
   * Returns false to cancel.
   */
  async beforePublish(studio: Studio, def: FurnitureDefinition, publishedId?: string): Promise<false | PublishPlan> {
    const old = publishedId ? studio.catalog.get(publishedId) : undefined;
    if (!old) return { def };
    const changes = structuralChanges(old, def);
    if (!changes.length) return { def };
    const rooms = await allRooms(studio);
    const impacts = rooms.map((r) => roomImpact(r, old, def, studio.catalog)).filter((x): x is RoomImpact => !!x);
    if (!impacts.length) return { def };
    const used = impacts.reduce((n, i) => n + i.count, 0);
    const sum = (k: keyof Pick<RoomImpact, 'rotationGone' | 'variantGone' | 'surfaceGone' | 'invalid'>) => impacts.reduce((n, i) => n + i[k], 0);
    const where = `${impacts.length} 個房間正在使用（共 ${used} 件）`;
    if (!impacts.some((i) => impactProblems(i))) {
      const ok = await dialogs.confirm({ message: `${where}。這次修改（${changes.map((c) => c.text).join('、')}）不會造成衝突，房間會直接套用。`, ok: '更新' });
      return ok ? { def } : false;
    }
    const detail = [
      `修改：${changes.map((c) => c.text).join('、')}`,
      where,
      sum('rotationGone') && `${sum('rotationGone')} 件使用了被移除的方向`,
      sum('variantGone') && `${sum('variantGone')} 件使用了被移除的變體`,
      sum('surfaceGone') && `${sum('surfaceGone')} 件小物放在被移除的承載面上`,
      sum('invalid') && `${sum('invalid')} 件會超出房間、互相重疊或放不下`,
      ...impacts.filter((i) => impactProblems(i)).map((i) => i.roomName),
    ].filter((x): x is string => !!x);
    const choice = await dialogs.choose({
      message: '這次修改會影響已布置的房間',
      detail,
      options: [
        { id: 'version', text: '發布為新版本（房間保留舊版）', tone: 'accent' },
        { id: 'copy', text: '另存為新家具' },
        { id: 'migrate', text: '更新並調整房間', tone: 'danger' },
      ],
    });
    const now = Date.now();
    if (choice === 'version') {
      return {
        def: { ...def, id: newId('lab'), createdAt: now, updatedAt: now },
        // the old version stays resolvable for rooms but leaves the inventory
        after: () => studio.catalog.setArchived(old.id, true),
      };
    }
    if (choice === 'copy') return { def: { ...def, id: newId('lab'), name: `${def.name} 2`.slice(0, 40), createdAt: now, updatedAt: now } };
    if (choice !== 'migrate') return false;
    return {
      def,
      after: async () => {
        for (const r of rooms) {
          if (!impacts.some((i) => i.roomId === r.id)) continue;
          const next = migrateRoom(r, def);
          if (r === studio.state.room) { studio.loadRoom(next); await studio.saveNow(); }
          else await roomsRepo.put(next);
        }
        const left = sum('invalid');
        toast(left ? `已更新 ${impacts.length} 個房間；${left} 件需要手動調整位置` : `已更新 ${impacts.length} 個房間`);
      },
    };
  },
  /** Rooms using a definition (archive confirmation). */
  async usage(studio: Studio, id: string): Promise<number> {
    return (await allRooms(studio)).filter((r) => r.furnitureInstances.some((i) => i.furnitureId === id)).length;
  },
  async publishMaterial(catalog: FurnitureCatalog, m: CustomMaterial) {
    const blob = await getAsset(m.assetId);
    if (!blob) throw new Error('material image missing');
    await catalog.publishMaterial(m, blob);
    forgetMaterialThumb(m);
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
  ExportButton,
  ImportButton,
  MaterialPreview,
  MaterialThumb,
};
