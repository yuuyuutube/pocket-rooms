/** Room list (multiple rooms, each fully independent in IndexedDB). */
import { useEffect, useRef, useState } from 'preact/hooks';
import { useDismiss, useStudio } from './hooks';
import { Icon, IconButton } from './components/controls';
import { dialogs, toast } from './components/overlays';
import { assetUrl } from '../data/assets';
import { kvGet, worldName } from '../data/db';
import { BackupButton } from './WorldBackup';
import { roomsRepo, type RoomMeta } from '../data/repo';
import { parseRoomJson } from '../model/validate';
import { downloadBlob, safeFileName } from '../render/photo';
import { ENGINE } from '../engine/config';
import * as I from './icons';
import { christmasRoom } from '../content/rooms/seed';
import { snowviewRoom } from '../content/rooms/snowview';
import { sheepNewYearRoom } from '../content/rooms/sheepNewYear';
import { SKY_RETREATS } from '../content/rooms/skyRetreats';

const SIZES: Array<[number, number]> = [[6, 6], [8, 8], [10, 8], [12, 12]];

export function WorldPanel({ onClose, coverTick }: { onClose: () => void; coverTick: number }) {
  const [s, studio] = useStudio();
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [menu, setMenu] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const createRef = useRef<HTMLDivElement>(null);
  useDismiss(creating, createRef, () => setCreating(false));

  useEffect(() => {
    void studio.refreshRooms();
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const out: Record<string, string> = {};
      for (const r of s.rooms) {
        const url = (r.thumbnail && (await assetUrl(r.thumbnail))) || (await kvGet<string | null>(`thumb:${r.id}`, null));
        if (url) out[r.id] = url;
      }
      if (alive) setThumbs(out);
    })();
    return () => { alive = false; };
  }, [s.rooms, coverTick]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !dialogs.isOpen() && !creating && !menu) onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [creating, menu]);

  const open = async (id: string) => {
    await studio.openRoom(id);
    onClose();
  };

  const create = async (w: number, d: number) => {
    setCreating(false);
    await studio.createRoom('新房間', w, d);
    onClose();
  };

  const importFile = async (file: File) => {
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('too large');
      const room = parseRoomJson(await file.text());
      const fresh = await studio.importRoom(room);
      toast(`已匯入「${fresh.name}」`);
    } catch (e) {
      console.warn(e);
      toast('無法讀取這個檔案');
    }
  };

  return (
    <div class="world" role="dialog" aria-modal="true" aria-label="我的房間們">
      <div class="world-head">
        <IconButton icon={I.mdiArrowLeft} label="返回" onClick={onClose} />
        {worldName() && <span class="world-badge" data-tip="測試世界"><Icon path={I.mdiTestTube} size={18} />{worldName()}</span>}
        <div class="grow" />
        <BackupButton />
        <IconButton icon={I.mdiFileImportOutline} label="匯入房間 (JSON)" onClick={() => fileRef.current?.click()} />
        <div class="pop-anchor" ref={createRef}>
          <IconButton icon={I.mdiHomePlusOutline} label="新房間" tone="accent" active={creating} onClick={() => setCreating(!creating)} />
          {creating && (
            <div class="popover pop-right size-pop">
              {SIZES.map(([w, d]) => (
                <button type="button" class="size-chip" onClick={() => void create(w, d)} aria-label={`${w} x ${d}`}>
                  <SizeGlyph w={w} d={d} />
                  <span>{w}×{d}</span>
                </button>
              ))}
              <button type="button" class="size-chip" aria-label="建立聖誕小屋" onClick={() => void (async () => {
                setCreating(false);
                const room = await studio.importRoom(christmasRoom());
                await studio.openRoom(room.id);
                onClose();
              })()}><Icon path={I.mdiPineTree} size={26} /><span>聖誕小屋</span></button>
              <button type="button" class="size-chip" aria-label="建立雪見溫泉旅館" onClick={() => void (async () => {
                setCreating(false);
                const room = await studio.importRoom(snowviewRoom());
                await studio.openRoom(room.id);
                onClose();
              })()}><SizeGlyph w={9} d={8} /><span>雪見溫泉旅館</span></button>
              <button type="button" class="size-chip" aria-label="建立綿羊迎春小町" onClick={() => void (async () => {
                setCreating(false);
                const room = await studio.importRoom(sheepNewYearRoom());
                await studio.openRoom(room.id);
                onClose();
              })()}><SizeGlyph w={10} d={8} /><span>綿羊迎春小町</span></button>
              {SKY_RETREATS.map(({name,make})=>(<button type="button" class="size-chip" aria-label={`建立${name}`} onClick={()=>void (async()=>{
                setCreating(false);
                const room=await studio.importRoom(make());
                await studio.openRoom(room.id);
                onClose();
              })()}><SizeGlyph w={10} d={10}/><span>{name}</span></button>))}
            </div>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const f = (e.target as HTMLInputElement).files?.[0];
            (e.target as HTMLInputElement).value = '';
            if (f) void importFile(f);
          }}
        />
      </div>
      <div class="world-grid">
        {s.rooms.map((r) => (
          <RoomCard
            key={r.id}
            meta={r}
            thumb={thumbs[r.id]}
            current={r.id === s.room.id}
            menuOpen={menu === r.id}
            setMenu={(v) => setMenu(v ? r.id : null)}
            onOpen={() => void open(r.id)}
          />
        ))}
      </div>
    </div>
  );
}

function SizeGlyph({ w, d }: { w: number; d: number }) {
  const k = 26 / ENGINE.maxRoomSize * 2;
  const a = w * k, b = d * k;
  const pts = `${b} 0 ${a + b} ${a / 2} ${a} ${(a + b) / 2} 0 ${b / 2}`;
  // simple iso diamond, proportional to the room size
  return (
    <svg width={a + b + 2} height={(a + b) / 2 + 2} viewBox={`-1 -1 ${a + b + 2} ${(a + b) / 2 + 2}`} aria-hidden="true">
      <polygon points={pts} fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
    </svg>
  );
}

function RoomCard({ meta, thumb, current, menuOpen, setMenu, onOpen }: { meta: RoomMeta; thumb?: string; current: boolean; menuOpen: boolean; setMenu: (v: boolean) => void; onOpen: () => void }) {
  const [, studio] = useStudio();
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(menuOpen, ref, () => setMenu(false));

  const rename = async () => {
    setMenu(false);
    const name = await dialogs.prompt({ value: meta.name, ok: '好' });
    if (name) await studio.renameRoom(meta.id, name);
  };
  const duplicate = async () => {
    setMenu(false);
    await studio.duplicateRoom(meta.id);
  };
  const exportJson = async () => {
    setMenu(false);
    if (current) await studio.saveNow();
    const room = await roomsRepo.get(meta.id);
    if (!room) return;
    const blob = new Blob([JSON.stringify({ kind: 'pocket-rooms/room', schemaVersion: room.schemaVersion, room }, null, 1)], { type: 'application/json' });
    downloadBlob(blob, `${safeFileName(room.name)}.json`);
  };
  const remove = async () => {
    setMenu(false);
    const ok = await dialogs.confirm({ message: `刪除「${meta.name}」？刪除後無法復原。`, ok: '刪除', danger: true });
    if (ok) await studio.deleteRoom(meta.id);
  };

  return (
    <div class={`room-card ${current ? 'is-current' : ''}`}>
      <button type="button" class="room-card-main" onClick={onOpen} aria-label={meta.name}>
        <div class="room-thumb">
          {thumb ? <img src={thumb} alt="" draggable={false} /> : <SizeGlyph w={meta.size.w} d={meta.size.d} />}
        </div>
        <div class="room-card-name">{meta.name}</div>
      </button>
      <div class="room-card-menu" ref={ref}>
        <IconButton icon={I.mdiDotsHorizontal} label="更多" size="sm" tone="ghost" active={menuOpen} onClick={() => setMenu(!menuOpen)} />
        {menuOpen && (
          <div class="popover pop-right card-pop">
            <IconButton icon={I.mdiRenameOutline} label="重新命名" onClick={() => void rename()} />
            <IconButton icon={I.mdiContentCopy} label="複製房間" onClick={() => void duplicate()} />
            <IconButton icon={I.mdiFileExportOutline} label="匯出 JSON" onClick={() => void exportJson()} />
            <IconButton icon={I.mdiDeleteOutline} label="刪除" tone="danger" onClick={() => void remove()} />
          </div>
        )}
      </div>
      {current && <span class="current-pip" aria-hidden="true"><Icon path={I.mdiPencil} size={14} /></span>}
    </div>
  );
}
