/**
 * Blueprint editing (§9.11): the blueprint is laid out in a throwaway test room (the lab's
 * sandbox: nothing there is saved), edited with every normal tool, then saved as a new version
 * (same family) or as a new blueprint. The original blueprint and every copy already placed in
 * rooms never change.
 */
import type { Studio } from '../../studio/studio';
import { captureBlueprint, placeBlueprint } from '../../engine/blueprint';
import { ENGINE } from '../../engine/config';
import { createRoom } from '../../model/room';
import type { Blueprint, BlueprintOrigin } from '../../model/blueprint';
import { blueprintsRepo, nextVersion } from '../../data/blueprints';
import { isSampleBlueprint } from '../../content/blueprints';
import { dialogs, toast } from '../components/overlays';
import { storeCover } from './common';
import * as I from '../icons';

const PAD = 2;
const KEY = 'e_';

export async function editBlueprint(studio: Studio, bp: Blueprint, done: (saved?: Blueprint) => void) {
  const size = (v: number) => Math.max(6, Math.min(ENGINE.maxRoomSize, Math.ceil(v) + PAD * 2));
  const room = createRoom(bp.name, size(bp.bounds.w), size(bp.bounds.d));
  room.id = 'blueprint-edit';
  const placed = placeBlueprint(bp, studio.catalog, room, { x: PAD + bp.anchor.x, y: PAD + bp.anchor.y, z: bp.anchor.z }, { idOf: (k) => KEY + k });
  // furniture whose definition is gone cannot be shown or edited
  const start = { ...placed.room, furnitureInstances: placed.room.furnitureInstances.filter((i) => !!studio.catalog.get(i.furnitureId)) };
  const lost = placed.room.furnitureInstances.length - start.furnitureInstances.length;

  const finish = (saved?: Blueprint) => {
    studio.sandboxControl = undefined;
    studio.exitSandbox();
    done(saved);
  };
  const leave = async () => {
    if (studio.state.canUndo && !(await dialogs.confirm({ message: '放棄這次的修改？', ok: '放棄', danger: true }))) return;
    finish();
  };
  const save = async (asNew: boolean) => {
    const cur = studio.state.room;
    if (!cur.furnitureInstances.length) return toast('測試房間是空的');
    let name = bp.name;
    if (asNew) {
      const n = await dialogs.prompt({ value: `${bp.name} 2`, ok: '儲存' });
      if (!n) return;
      name = n;
    }
    // an item origin follows the same item (keys are re-numbered by capture)
    let origin: BlueprintOrigin = bp.origin;
    if (origin.kind === 'item') {
      const idx = cur.furnitureInstances.findIndex((i) => i.instanceId === KEY + (origin as { key: string }).key);
      origin = idx >= 0 ? { kind: 'item', key: `k${idx + 1}` } : { kind: 'min' };
    }
    const r = captureBlueprint(cur, studio.catalog, cur.furnitureInstances.map((i) => i.instanceId), {
      name, category: bp.category, tags: bp.tags, description: bp.description, origin,
    });
    if (!r.ok) return void dialogs.alert(r.reason === 'missing' ? '有找不到定義的家具' : '無法存成藍圖');
    let next: Blueprint = r.blueprint;
    if (bp.camera) next.camera = bp.camera;
    if (!asNew) next = { ...next, ...nextVersion(await blueprintsRepo.list(), bp) };
    try {
      const cover = await storeCover(next, studio.catalog);
      if (cover) next.cover = cover;
      const saved = await blueprintsRepo.put(next);
      toast(asNew ? `已存成新藍圖「${saved.name}」` : `已存成「${saved.name}」第 ${saved.version} 版`);
      finish(saved);
    } catch (e) {
      void dialogs.alert((e as Error).message || '儲存失敗');
    }
  };

  studio.sandboxControl = {
    scenes: [],
    switchTo: () => void studio.enterSandbox(start, [], 'blueprint'),
    back: () => void leave(),
    backLabel: '結束編輯藍圖',
    actions: [
      ...(isSampleBlueprint(bp.id) ? [] : [{ icon: I.mdiContentSaveOutline, label: '存成新版本（舊版本保留）', run: () => void save(false), tone: 'accent' as const }]),
      { icon: I.mdiContentSavePlusOutline, label: '另存成新藍圖', run: () => void save(true) },
    ],
  };
  await studio.enterSandbox(start, [], 'blueprint');
  if (lost) toast(`${lost} 件家具的定義遺失，無法編輯`);
}
