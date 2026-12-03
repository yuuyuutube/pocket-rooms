/**
 * STAGE 4.4 multi-selection UI: floating group actions (follows the camera), the list of what is
 * selected, the "select more" menu and the overlap list. Every action is one undo step.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { useDismiss, useStudio, useViewport } from './hooks';
import { Icon, IconButton, Segmented } from './components/controls';
import { useFurnitureThumb } from './thumbs';
import type { Studio } from '../studio/studio';
import type { ResolvedInstance } from '../engine/resolve';
import * as I from './icons';
import { blueprintSave } from './blueprints/BlueprintSave';

/** Screen rect around several instances. */
function unionRect(studio: Studio, ids: string[]): DOMRect | undefined {
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const id of ids) {
    const x = studio.scene.instanceClientRect(id);
    if (!x) continue;
    l = Math.min(l, x.left); t = Math.min(t, x.top); r = Math.max(r, x.right); b = Math.max(b, x.bottom);
  }
  return l === Infinity ? undefined : new DOMRect(l, t, r - l, b - t);
}

/** Positions a floating bar above (or below) a screen rect, kept on screen. */
export function barPosition(rect: DOMRect, w: number, h: number) {
  const vw = window.innerWidth;
  let left = rect.left + rect.width / 2 - w / 2;
  let top = rect.top - h - 10;
  if (top < 64) top = Math.min(rect.bottom + 10, window.innerHeight - h - 230);
  left = Math.max(8, Math.min(vw - w - 8, left));
  top = Math.max(64, top);
  return { left, top };
}

function useShake(bump: number) {
  const [shake, setShake] = useState(false);
  useEffect(() => {
    if (!bump) return;
    setShake(true);
    const t = setTimeout(() => setShake(false), 380);
    return () => clearTimeout(t);
  }, [bump]);
  return shake;
}

function useSize(ref: { current: HTMLElement | null }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (el && (el.offsetWidth !== size.w || el.offsetHeight !== size.h)) setSize({ w: el.offsetWidth, h: el.offsetHeight });
  });
  return size;
}

export function GroupBar() {
  const [s, studio] = useStudio();
  useViewport();
  const ref = useRef<HTMLDivElement>(null);
  const size = useSize(ref);
  const shake = useShake(s.bump);
  const [pop, setPop] = useState<'list' | 'more' | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  useDismiss(!!pop, popRef, () => setPop(null), ref);
  useEffect(() => { if (!s.group.length) setPop(null); }, [s.group.length]);

  if (!s.group.length || s.mode !== 'edit' || s.photo || s.dragging || s.array) return null;
  const rect = unionRect(studio, s.group);
  if (!rect) return null;
  const { left, top } = barPosition(rect, size.w || 360, size.h || 52);
  const grouped = !!studio.selectionGroupId();
  const res = studio.resolved();
  const anyGroupId = s.group.some((id) => res.get(id)?.inst.groupId);

  return (
    <div ref={ref} class={`selbar groupbar ${shake ? 'shake' : ''}`} style={{ left, top }} onPointerDown={(e) => e.stopPropagation()}>
      {pop && (
        <div class="popover bar-pop sel-pop" ref={popRef}>
          {pop === 'list'
            ? <SelList ids={s.group} onPick={(id) => { setPop(null); studio.select(id); }} onRemove={(id) => studio.toggleSelected(id)} />
            : <SelectMore onDone={() => setPop(null)} />}
        </div>
      )}
      <button type="button" class={`sel-count ${pop === 'list' ? 'is-on' : ''}`} aria-label="選取清單" aria-expanded={pop === 'list'} data-tip="選取清單" onClick={() => setPop(pop === 'list' ? null : 'list')}>
        <Icon path={I.mdiSelectionMultiple} size={20} />
        <b>{s.group.length}</b>
      </button>
      <IconButton icon={I.mdiRotateRight} label="整組旋轉 (R)" onClick={() => studio.rotateSelected()} />
      <IconButton icon={I.mdiArrowUpBold} label="整組升高 (PageUp)" onClick={() => studio.nudgeHeight(1)} />
      <IconButton icon={I.mdiArrowDownBold} label="整組降低 (PageDown)" onClick={() => studio.nudgeHeight(-1)} />
      <IconButton icon={I.mdiContentCopy} label="整組複製 (Ctrl+D)" onClick={() => studio.duplicateSelected()} />
      <IconButton icon={I.mdiViewGridPlusOutline} label="批次排列 / 階梯" onClick={() => studio.startArray('grid')} />
      {grouped || anyGroupId
        ? <IconButton icon={I.mdiUngroup} label="解除群組 (Ctrl+Shift+G)" onClick={() => studio.ungroup()} />
        : <IconButton icon={I.mdiGroup} label="建立群組 (Ctrl+G)" onClick={() => studio.makeGroup()} />}
      <IconButton icon={I.mdiPlusBoxMultipleOutline} label="選取更多" active={pop === 'more'} onClick={() => setPop(pop === 'more' ? null : 'more')} />
      <IconButton icon={I.mdiLayersPlus} label="存成藍圖" onClick={() => void blueprintSave.start(studio)} />
      <span class="bar-sep" />
      <IconButton icon={I.mdiDeleteOutline} label="整組收回 (Delete)" tone="danger" onClick={() => void studio.deleteSelected()} />
      <IconButton icon={I.mdiClose} label="取消選取 (Esc)" tone="ghost" onClick={() => studio.select(null)} />
    </div>
  );
}

/** Rows: thumbnail + name; tap picks, the cross removes from the selection. */
export function SelList({ ids, onPick, onRemove, current }: { ids: string[]; onPick: (id: string) => void; onRemove?: (id: string) => void; current?: string | null }) {
  const [, studio] = useStudio();
  const res = studio.resolved();
  return (
    <div class="sel-list" role="listbox">
      {ids.map((id) => {
        const r = res.get(id);
        return r ? <SelRow key={id} r={r} on={current === id} onPick={() => onPick(id)} onRemove={onRemove && (() => onRemove(id))} /> : null;
      })}
    </div>
  );
}

function SelRow({ r, on, onPick, onRemove }: { r: ResolvedInstance; on: boolean; onPick: () => void; onRemove?: () => void }) {
  const src = useFurnitureThumb(r.def, r.inst.variant, r.absRot, 64);
  const z = Math.round(r.box.z0 * 1000) / 1000;
  return (
    <div class={`sel-row ${on ? 'is-on' : ''}`} role="option" aria-selected={on}>
      <button type="button" class="sel-row-main" onClick={onPick}>
        {src ? <img src={src} alt="" draggable={false} /> : <span class="sel-thumb" />}
        <span class="sel-name">{r.def.name}</span>
        {z > 0 && <span class="sel-z"><Icon path={I.mdiArrowUpDown} size={14} />{z}</span>}
      </button>
      {onRemove && <IconButton icon={I.mdiClose} label="從選取中移除" size="sm" tone="ghost" onClick={onRemove} />}
    </div>
  );
}

/** Extends the selection: same furniture, same height, what it carries, everything; box-select basis. */
export function SelectMore({ onDone }: { onDone: () => void }) {
  const [s, studio] = useStudio();
  const run = (f: () => void) => () => { f(); onDone(); };
  return (
    <div class="sel-more">
      <button type="button" class="menu-row" onClick={run(() => studio.selectSameType())}><Icon path={I.mdiShapeOutline} size={20} /><span>同一種家具</span></button>
      <button type="button" class="menu-row" onClick={run(() => studio.selectSameHeight())}><Icon path={I.mdiFormatAlignMiddle} size={20} /><span>同一個高度</span></button>
      <button type="button" class="menu-row" onClick={run(() => studio.selectWithChildren())}><Icon path={I.mdiFileTreeOutline} size={20} /><span>連同上面的物品</span></button>
      <button type="button" class="menu-row" onClick={run(() => studio.selectAll())}><Icon path={I.mdiSelectAll} size={20} /><span>全部 (Ctrl+A)</span></button>
      <div class="menu-sep" />
      <Segmented<'screen' | 'ground'>
        label="框選依據"
        value={s.marqueeMode}
        onChange={(m) => studio.setMarqueeMode(m)}
        options={[
          { value: 'screen', icon: I.mdiSelectionDrag, label: '框選：整件在框內' },
          { value: 'ground', icon: I.mdiFloorPlan, label: '框選：地面位置在框內' },
        ]}
      />
    </div>
  );
}
