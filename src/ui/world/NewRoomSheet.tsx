/**
 * Creating a room: blank (name, size, floor, wallpaper, category), from a built-in example,
 * or from a room file. Copies of existing rooms are made from the room sheet.
 */
import { useRef, useState } from 'preact/hooks';
import { useStudio } from '../hooks';
import { Icon, IconButton, Segmented, Stepper, TextButton } from '../components/controls';
import { toast } from '../components/overlays';
import * as I from '../icons';
import { ENGINE } from '../../engine/config';
import { floorList, wallList } from '../../art/materials';
import { materialThumb } from '../thumbs';
import { DEFAULT_FLOOR, DEFAULT_WALLPAPER } from '../../model/room';
import { parseRoomJson } from '../../model/validate';
import type { RoomCategory } from '../../data/roomCategories';
import type { RoomData } from '../../model/types';
import { christmasRoom, sampleRoom, skyLabRoom, emptyRoom } from '../../content/rooms/seed';
import { snowviewRoom } from '../../content/rooms/snowview';
import { sheepNewYearRoom } from '../../content/rooms/sheepNewYear';
import { SKY_RETREATS } from '../../content/rooms/skyRetreats';
import { SizeGlyph, categoryIcon } from './common';

interface Template { id: string; make: () => RoomData; icon?: string }
const TEMPLATES: Template[] = [
  ...SKY_RETREATS.map(({id,make})=>({id,make,icon:I.mdiCubeOutline})),
  { id: 'tpl-my-room', make: sampleRoom, icon: I.mdiSofaOutline },
  { id: 'tpl-christmas', make: christmasRoom, icon: I.mdiPineTree },
  { id: 'tpl-snowview', make: snowviewRoom, icon: I.mdiSnowflake },
  { id: 'tpl-sheep', make: sheepNewYearRoom, icon: I.mdiStarOutline },
  { id: 'tpl-sky-lab', make: skyLabRoom, icon: I.mdiCubeOutline },
  { id: 'tpl-empty', make: emptyRoom },
];
const PRESETS: Array<[number, number]> = [[6, 6], [8, 8], [10, 8], [12, 12]];

export function NewRoomSheet({ categories, defaultCategory, onClose, onCreated }: {
  categories: RoomCategory[]; defaultCategory?: string; onClose: () => void; onCreated: (room: RoomData, enter: boolean) => void;
}) {
  const [, studio] = useStudio();
  const [tab, setTab] = useState<'blank' | 'template'>('blank');
  const [name, setName] = useState('新房間');
  const [w, setW] = useState(8);
  const [d, setD] = useState(8);
  const [floor, setFloor] = useState(DEFAULT_FLOOR);
  const [wall, setWall] = useState(DEFAULT_WALLPAPER);
  const [cat, setCat] = useState<string | undefined>(defaultCategory);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [templates] = useState(() => TEMPLATES.map((t) => ({ ...t, room: t.make() })));

  const createBlank = async () => {
    if (busy) return;
    setBusy(true);
    await studio.createRoom(name.trim() || '新房間', w, d, { floor, wallpaper: wall, categoryId: cat });
    onCreated(studio.state.room, true);
  };
  const fromTemplate = async (t: Template & { room: RoomData }) => {
    if (busy) return;
    setBusy(true);
    const room = await studio.createFromTemplate(t.room, t.id);
    if (cat) await studio.updateRoomMeta(room.id, { categoryId: cat });
    await studio.openRoom(room.id);
    onCreated(room, true);
  };
  const importFile = async (file: File) => {
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('too large');
      const room = await studio.importRoom(parseRoomJson(await file.text()));
      toast(`已匯入「${room.name}」`);
      onCreated(room, false);
    } catch (e) {
      console.warn(e);
      toast('無法讀取這個檔案');
    }
  };

  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
  return (
    <div class="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={onKey}>
      <div class="sheet new-room-sheet" role="dialog" aria-modal="true" aria-label="新房間">
        <div class="sheet-head">
          <Segmented label="建立方式" value={tab} onChange={setTab} options={[
            { value: 'blank', icon: I.mdiHomePlusOutline, label: '空白房間' },
            { value: 'template', icon: I.mdiViewGridOutline, label: '從範例建立' },
          ]} />
          <IconButton icon={I.mdiFileImportOutline} label="匯入房間檔案 (JSON)" onClick={() => fileRef.current?.click()} />
          <div class="grow" />
          <IconButton icon={I.mdiClose} label="關閉" tone="ghost" onClick={onClose} />
        </div>
        <div class="sheet-body">
          {tab === 'blank' ? (
            <>
              <input class="text-input" value={name} maxLength={40} aria-label="房間名稱" onInput={(e) => setName((e.target as HTMLInputElement).value)} />
              <div class="new-size">
                <div class="new-size-glyph"><SizeGlyph w={w} d={d} size={44} /></div>
                <div class="new-size-steps">
                  <Stepper icon={I.isoWidth} label="寬" value={w} min={ENGINE.minRoomSize} max={ENGINE.maxRoomSize} onChange={setW} />
                  <Stepper icon={I.isoDepth} label="深" value={d} min={ENGINE.minRoomSize} max={ENGINE.maxRoomSize} onChange={setD} />
                </div>
                <div class="chip-row">
                  {PRESETS.map(([pw, pd]) => (
                    <button type="button" key={`${pw}x${pd}`} class={`chip ${pw === w && pd === d ? 'is-on' : ''}`} onClick={() => { setW(pw); setD(pd); }}>{pw}×{pd}</button>
                  ))}
                </div>
              </div>
              <MaterialRow label="地板" icon={I.mdiFloorPlan} list={floorList()} value={floor} onChange={setFloor} />
              <MaterialRow label="壁紙" icon={I.mdiWallpaper} list={wallList()} value={wall} onChange={setWall} />
            </>
          ) : (
            <div class="template-grid">
              {templates.map((t) => (
                <button type="button" key={t.id} class="template-card" disabled={busy} onClick={() => void fromTemplate(t)} aria-label={`建立${t.room.name}`}>
                  <span class="template-glyph"><SizeGlyph w={t.room.size.w} d={t.room.size.d} size={40} />{t.icon && <Icon path={t.icon} size={20} />}</span>
                  <span class="template-name">{t.room.name}</span>
                  <span class="template-meta">{t.room.size.w}×{t.room.size.d}・{t.room.furnitureInstances.length} 件</span>
                </button>
              ))}
            </div>
          )}
          <div class="chip-row" aria-label="分類">
            <button type="button" class={`chip ${!cat ? 'is-on' : ''}`} onClick={() => setCat(undefined)}>未分類</button>
            {categories.map((c) => (
              <button type="button" key={c.id} class={`chip ${c.id === cat ? 'is-on' : ''}`} onClick={() => setCat(c.id)}>
                <Icon path={categoryIcon(c)} size={16} />{c.name}
              </button>
            ))}
          </div>
          {tab === 'blank' && (
            <div class="sheet-foot">
              <TextButton tone="accent" disabled={busy} onClick={() => void createBlank()}><Icon path={I.mdiHomePlusOutline} size={18} />建立</TextButton>
            </div>
          )}
        </div>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => {
          const f = (e.target as HTMLInputElement).files?.[0];
          (e.target as HTMLInputElement).value = '';
          if (f) void importFile(f);
        }} />
      </div>
    </div>
  );
}

function MaterialRow({ label, icon, list, value, onChange }: {
  label: string; icon: string; list: ReturnType<typeof floorList> | ReturnType<typeof wallList>; value: string; onChange: (id: string) => void;
}) {
  return (
    <div class="mat-row" role="radiogroup" aria-label={label}>
      <Icon path={icon} size={20} />
      <div class="mat-scroll">
        {list.map((m) => (
          <button type="button" key={m.id} role="radio" aria-checked={m.id === value} class={`mat-chip ${m.id === value ? 'is-on' : ''}`}
            data-tip={m.name} aria-label={m.name} onClick={() => onChange(m.id)}>
            <img src={materialThumb(m)} alt="" draggable={false} />
          </button>
        ))}
      </div>
    </div>
  );
}
