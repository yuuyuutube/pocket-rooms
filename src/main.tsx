import { render } from 'preact';
import './ui/styles/app.css';
import './ui/styles/lab.css';
import { FurnitureCatalog } from './data/catalog';
import { prefs, roomsRepo } from './data/repo';
import { installSkyRetreats } from './data/skyRetreatSeeds';
import { seedRooms, emptyRoom, LATER_SEEDS } from './content/rooms/seed';
import { RoomScene } from './render/scene';
import { Studio } from './studio/studio';
import { InputController } from './studio/input';
import { installShortcuts } from './studio/shortcuts';
import { App } from './ui/App';
import { dialogs, toast } from './ui/components/overlays';
import { captureAutoThumb } from './ui/autoThumb';
import type { RoomData } from './model/types';

async function loadInitialRoom(): Promise<{ room: RoomData; persistent: boolean }> {
  try {
    if ((await roomsRepo.roomCount()) === 0) {
      // first launch (or every room was removed outside the app): seed sample rooms
      const rooms = (await prefs.seeded()) ? [emptyRoom()] : seedRooms();
      for (const r of rooms) await roomsRepo.put(r);
      await prefs.setSeeded();
      await prefs.setSeedLevel(Math.max(...LATER_SEEDS.map((x) => x.level), 1));
    } else {
      // sample rooms added in later versions arrive once, as new rooms (nothing is overwritten)
      const level = await prefs.seedLevel();
      for (const s of LATER_SEEDS) if (s.level > level) await roomsRepo.put({ ...s.make(), createdAt: Date.now(), updatedAt: Date.now() });
      const top = Math.max(level, ...LATER_SEEDS.map((x) => x.level));
      if (top !== level) await prefs.setSeedLevel(top);
    }
    await installSkyRetreats();
    const last = await prefs.lastRoom();
    const room = (last && (await roomsRepo.get(last))) || (await roomsRepo.get((await roomsRepo.list())[0].id));
    if (!room) throw new Error('no room');
    return { room, persistent: true };
  } catch (e) {
    console.error('IndexedDB unavailable, running without saving', e);
    return { room: seedRooms()[0], persistent: false };
  }
}

async function main() {
  const stageEl = document.getElementById('stage')!;
  const uiEl = document.getElementById('ui')!;
  const catalog = new FurnitureCatalog();
  await catalog.loadCustom();
  const { room, persistent } = await loadInitialRoom();

  const scene = new RoomScene();
  let studio: Studio | undefined;
  await scene.init(stageEl, () => studio?.renderScene());
  studio = new Studio(catalog, scene, { confirm: dialogs.confirm, toast, choose: dialogs.choose }, room);
  studio.emit();
  // lab publishes are usable at once: no reload, no rebuild
  catalog.onChange(() => studio?.refresh());

  const input = new InputController(scene.canvas, studio);
  installShortcuts(studio, input, () => dialogs.isOpen() || !!document.querySelector('.world, .lab, .tour, .sheet-back'));

  if (import.meta.env.DEV) (window as unknown as { __studio: Studio }).__studio = studio;
  render(<App studio={studio} />, uiEl);
  document.getElementById('boot')?.remove();

  if (persistent) {
    void studio.loadPrefs();
    void studio.refreshRooms();
  } else {
    setTimeout(() => toast('無法使用瀏覽器儲存空間，這次的變更不會被保存'), 600);
  }

  const s = studio;
  const flush = () => {
    if (s.state.save !== 'saved' || s.cameraMoved()) void s.saveNow();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flush();
      captureAutoThumb(s);
    }
  });
  window.addEventListener('pagehide', flush);
  window.addEventListener('beforeunload', flush);
  window.addEventListener('resize', () => s.viewChanged());
  // first auto thumbnail once textures are in
  setTimeout(() => void scene.whenLoaded().then(() => captureAutoThumb(s)), 1500);
}

void main();
