/** Floating actions next to the selected furniture. Follows the camera. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { useDismiss, useStudio, useViewport } from './hooks';
import { Icon, IconButton, swatchStyle } from './components/controls';
import * as I from './icons';
import { SelList, SelectMore } from './GroupBar';
import { blueprintSave } from './blueprints/BlueprintSave';

export function SelectionBar() {
  const [s, studio] = useStudio();
  useViewport();
  const ref = useRef<HTMLDivElement>(null);
  const [info, setInfo] = useState(false);
  const infoRef = useRef<HTMLDivElement>(null);
  const [pop, setPop] = useState<'stack' | 'more' | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  useDismiss(!!pop, popRef, () => setPop(null), ref);
  const [shake, setShake] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useDismiss(info, infoRef, () => setInfo(false));

  useEffect(() => {
    if (!s.bump) return;
    setShake(true);
    const t = setTimeout(() => setShake(false), 380);
    return () => clearTimeout(t);
  }, [s.bump]);
  useEffect(() => { setInfo(false); setPop(null); }, [s.selection]);
  useEffect(() => {
    const el = ref.current;
    if (el && (el.offsetWidth !== size.w || el.offsetHeight !== size.h)) setSize({ w: el.offsetWidth, h: el.offsetHeight });
  });

  const sel = s.selection && s.mode === 'edit' && !s.photo && !s.dragging && !s.array ? studio.selected() : undefined;
  if (!sel) return null;
  const rect = studio.scene.instanceClientRect(sel.inst.instanceId);
  if (!rect) return null;

  const vw = window.innerWidth;
  const w = size.w || 220;
  const h = size.h || 52;
  let left = rect.left + rect.width / 2 - w / 2;
  let top = rect.top - h - 10;
  if (top < 64) top = Math.min(rect.bottom + 10, window.innerHeight - h - 230);
  left = Math.max(8, Math.min(vw - w - 8, left));
  top = Math.max(64, top);

  const variants = sel.def.variants;
  const cur = sel.inst.variant ?? variants[0]?.id;
  const fav = s.favorites.includes(sel.def.id);
  const carries = s.room.furnitureInstances.some((i) => i.parentInstanceId === sel.inst.instanceId);

  return (
    <div ref={ref} class={`selbar ${shake ? 'shake' : ''}`} style={{ left, top }} onPointerDown={(e) => e.stopPropagation()}>
      <IconButton icon={I.mdiRotateRight} label="旋轉 (R)" onClick={() => studio.rotateSelected()} />
      <IconButton icon={I.mdiContentCopy} label="複製 (Ctrl+D)" onClick={() => studio.duplicateSelected()} />
      {variants.length > 1 && (
        <div class="variant-row" role="radiogroup" aria-label="顏色">
          {variants.map((v) => (
            <button
              type="button"
              role="radio"
              aria-checked={v.id === cur}
              aria-label={v.name ?? v.id}
              class={`swatch sm ${v.id === cur ? 'is-on' : ''}`}
              style={swatchStyle(v.swatch)}
              onClick={() => v.id !== cur && studio.setVariant(v.id)}
            />
          ))}
        </div>
      )}
      {pop && (
        <div class="popover bar-pop sel-pop" ref={popRef}>
          {pop === 'stack'
            ? <SelList ids={s.stack} current={s.selection} onPick={(id) => studio.select(id)} />
            : <SelectMore onDone={() => setPop(null)} />}
        </div>
      )}
      {s.stack.length > 1 && s.stack.includes(sel.inst.instanceId) && (
        <IconButton icon={I.mdiLayersOutline} label="重疊在這裡的家具" active={pop === 'stack'} onClick={() => setPop(pop === 'stack' ? null : 'stack')} />
      )}
      <IconButton icon={I.mdiViewGridPlusOutline} label="批次排列 / 階梯" onClick={() => studio.startArray(sel.spatial ? 'stairs' : 'grid')} />
      <IconButton icon={I.mdiPlusBoxMultipleOutline} label="選取更多" active={pop === 'more'} onClick={() => setPop(pop === 'more' ? null : 'more')} />
      {carries && <IconButton icon={I.mdiLayersPlus} label="連同上面的物品存成藍圖" onClick={() => void blueprintSave.start(studio)} />}
      <IconButton icon={fav ? I.mdiHeart : I.mdiHeartOutline} label={fav ? '取消最愛' : '加入最愛'} active={fav} onClick={() => studio.toggleFavorite(sel.def.id)} />
      <div class="pop-anchor" ref={infoRef}>
        <IconButton icon={I.mdiInformationOutline} label="資訊" active={info} onClick={() => setInfo(!info)} />
        {info && (
          <div class="popover pop-up info-pop">
            <div class="info-name">{sel.def.name}</div>
            <div class="info-dims">
              <span><Icon path={I.isoWidth} size={18} stroke />{sel.def.footprint.w}</span>
              <span><Icon path={I.isoDepth} size={18} stroke />{sel.def.footprint.d}</span>
              <span><Icon path={I.mdiArrowUpDown} size={18} />{sel.def.height}</span>
            </div>
            {sel.def.description && <div class="info-desc">{sel.def.description}</div>}
          </div>
        )}
      </div>
      <span class="bar-sep" />
      <IconButton icon={I.mdiDeleteOutline} label="收回 (Delete)" tone="danger" onClick={() => void studio.deleteSelected()} />
    </div>
  );
}
