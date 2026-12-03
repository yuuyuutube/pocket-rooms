/**
 * STAGE 4.4c build tools UI: the batch bar (repeat along directions / stairs, live preview,
 * one undo step) and the height filter bar (hide above, single layer, hide a layer).
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { useDismiss, useStudio } from './hooks';
import { Icon, IconButton, Segmented, TextButton } from './components/controls';
import { NumStep } from './blueprints/fields';
import { ENGINE } from '../engine/config';
import { ARRAY_LIMITS, defaultStairs, type ArrayDir, type ArraySpec } from '../engine/array';
import { GROUP_REASON_TEXT } from '../engine/group';
import type { LayerFilter } from '../studio/studio';
import * as I from './icons';

const DIR_ICON: Record<ArrayDir, string> = { 'x+': I.mdiArrowBottomRight, 'y+': I.mdiArrowBottomLeft, 'x-': I.mdiArrowTopLeft, 'y-': I.mdiArrowTopRight };
const HSTEP = ENGINE.subGrid;

export function ArrayBar() {
  const [s, studio] = useStudio();
  const [pop, setPop] = useState(false);
  const [shake, setShake] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  useDismiss(pop, popRef, () => setPop(false), ref);
  useEffect(() => {
    if (!s.bump) return;
    setShake(true);
    const t = setTimeout(() => setShake(false), 380);
    return () => clearTimeout(t);
  }, [s.bump]);
  const a = s.array;
  useEffect(() => { if (!a?.bad) setPop(false); }, [a?.bad]);
  if (!a || s.mode !== 'edit' || s.photo) return null;
  const spec = a.spec;
  const set = (patch: Partial<ArraySpec>) => studio.setArray({ ...spec, ...patch } as ArraySpec);
  const zStep = s.zSnap;

  return (
    <div ref={ref} class={`toolbar array-bar ${shake ? 'shake' : ''}`} onPointerDown={(e) => e.stopPropagation()}>
      {pop && (
        <div class="popover bar-pop sel-pop" ref={popRef}>
          {a.reasons.map((r) => (
            <div class="bp-issue is-bad" key={r.name + r.reason}>
              <b>{r.name}</b>
              <span>{GROUP_REASON_TEXT[r.reason]}</span>
            </div>
          ))}
        </div>
      )}
      <Segmented<ArraySpec['kind']>
        label="排列方式"
        value={spec.kind}
        onChange={(k) => studio.setArray(k === 'grid' ? { kind: 'grid', nx: 4, ny: 1, nz: 1, dirX: 1, dirY: 1, gap: 0, gapZ: 0 } : defaultStairs(a.size))}
        options={[
          { value: 'grid', icon: I.mdiViewGridPlusOutline, label: '沿方向重複 / 矩形填充 / 往上疊' },
          { value: 'stairs', icon: I.mdiStairsUp, label: '階梯' },
        ]}
      />
      <span class="bar-sep" />
      {spec.kind === 'grid' ? (
        <div class="array-fields">
          <div class="array-axis">
            <IconButton icon={spec.dirX > 0 ? I.mdiArrowBottomRight : I.mdiArrowTopLeft} label="換方向" size="sm" onClick={() => set({ dirX: spec.dirX > 0 ? -1 : 1 })} />
            <NumStep icon={I.isoWidth} stroke label="這個方向的數量" value={spec.nx} step={1} min={1} max={ARRAY_LIMITS.perAxis} onChange={(v) => set({ nx: v })} />
          </div>
          <div class="array-axis">
            <IconButton icon={spec.dirY > 0 ? I.mdiArrowBottomLeft : I.mdiArrowTopRight} label="換方向" size="sm" onClick={() => set({ dirY: spec.dirY > 0 ? -1 : 1 })} />
            <NumStep icon={I.isoDepth} stroke label="這個方向的數量" value={spec.ny} step={1} min={1} max={ARRAY_LIMITS.perAxis} onChange={(v) => set({ ny: v })} />
          </div>
          <NumStep icon={I.mdiArrowUp} label="往上疊的層數" value={spec.nz} step={1} min={1} max={ARRAY_LIMITS.perAxis} onChange={(v) => set({ nz: v })} />
          <NumStep icon={I.mdiArrowExpandHorizontal} label="水平間距" value={spec.gap} step={HSTEP} min={0} max={10} onChange={(v) => set({ gap: v })} />
          {spec.nz > 1 && <NumStep icon={I.mdiArrowExpandVertical} label="垂直間距" value={spec.gapZ} step={zStep} min={0} max={10} onChange={(v) => set({ gapZ: v })} />}
        </div>
      ) : (
        <div class="array-fields">
          <Segmented<ArrayDir>
            label="方向"
            value={spec.dir}
            onChange={(dir) => set({ dir, run: dir[0] === spec.dir[0] ? spec.run : dir[0] === 'x' ? a.size.w || spec.run : a.size.d || spec.run })}
            options={(['x+', 'y+', 'x-', 'y-'] as ArrayDir[]).map((d) => ({ value: d, icon: DIR_ICON[d], label: '方向' }))}
          />
          <NumStep icon={I.mdiStairs} label="階數" value={spec.count} step={1} min={2} max={ARRAY_LIMITS.steps} onChange={(v) => set({ count: v })} />
          <NumStep icon={I.mdiArrowExpandHorizontal} label="每階水平距離" value={spec.run} step={HSTEP} min={0} max={8} onChange={(v) => set({ run: v })} />
          <NumStep icon={I.mdiArrowExpandVertical} label="每階高度差（負數往下）" value={spec.rise} step={zStep} min={-4} max={4} onChange={(v) => set({ rise: v })} />
        </div>
      )}
      <span class="bar-sep" />
      {(a.bad > 0 || a.tooMany) && (
        <button
          type="button"
          class={`sel-count is-bad ${pop ? 'is-on' : ''}`}
          aria-label={`${a.bad} 份放不下`}
          data-tip={a.tooMany ? `一次最多 ${ARRAY_LIMITS.items} 件` : '為什麼放不下'}
          aria-expanded={pop}
          onClick={() => a.reasons.length && setPop(!pop)}
        >
          <Icon path={I.mdiAlertCircleOutline} size={20} />
          <b>{a.bad}{a.tooMany ? '+' : ''}</b>
        </button>
      )}
      <TextButton tone="accent" disabled={!a.good} onClick={() => studio.applyArray(a.bad > 0)}>
        <Icon path={I.mdiCheck} size={18} />
        {a.bad ? `放置可以放的 ${a.good} 份` : `放置 ${a.good} 份`}
      </TextButton>
      <IconButton icon={I.mdiClose} label="取消 (Esc)" tone="ghost" onClick={() => studio.cancel()} />
    </div>
  );
}

const LAYER_MODES: Array<{ value: LayerFilter['mode']; icon: string; label: string }> = [
  { value: 'above', icon: I.mdiFormatVerticalAlignTop, label: '隱藏這個高度以上' },
  { value: 'only', icon: I.mdiLayersSearchOutline, label: '只編輯這一層（其他變淡、不能選）' },
  { value: 'hide', icon: I.mdiEyeOffOutline, label: '隱藏這一層' },
];

export function LayerBar() {
  const [s, studio] = useStudio();
  const l = s.layer;
  if (!l || s.mode !== 'edit' || s.photo || s.array) return null;
  const hidden = studio.layerSets().locked.size;
  return (
    <div class="layer-bar" onPointerDown={(e) => e.stopPropagation()}>
      <Segmented<LayerFilter['mode']> label="高度篩選" value={l.mode} options={LAYER_MODES} onChange={(mode) => studio.setLayer({ ...l, mode })} />
      <IconButton icon={I.mdiArrowDownBold} label="降低" size="sm" disabled={l.z <= 0} onClick={() => studio.stepLayer(-1)} />
      <div class="height-val" aria-live="polite" data-tip={`${hidden} 件被隱藏或鎖定`}>{+l.z.toFixed(3)}</div>
      <IconButton icon={I.mdiArrowUpBold} label="升高" size="sm" onClick={() => studio.stepLayer(1)} />
      <IconButton icon={I.mdiClose} label="關閉高度篩選" size="sm" tone="ghost" onClick={() => studio.setLayer(null)} />
    </div>
  );
}
