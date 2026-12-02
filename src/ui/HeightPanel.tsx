/**
 * Height controls for spatial building. Shown only while placing a spatial item or when one
 * is selected. Up / down step by the height snap; the track sets a height directly (drag or tap,
 * mouse and touch); the magnet toggles auto height (stick to touched faces, else the floor).
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { ENGINE } from '../engine/config';
import { useStudio } from './hooks';
import { IconButton, Segmented, Toggle } from './components/controls';
import * as I from './icons';

const SNAP_TEXT: Record<number, string> = { 1: '1', 0.5: '½', 0.25: '¼', 0.125: '⅛' };
const fmt = (z: number) => String(Math.round(z * 1000) / 1000);

export function HeightPanel() {
  const [s, studio] = useStudio();
  const trackRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [shake, setShake] = useState(false);
  const target = studio.heightTarget();

  useEffect(() => {
    if (!s.bump || target !== 'selection') return;
    setShake(true);
    const t = setTimeout(() => setShake(false), 380);
    return () => clearTimeout(t);
  }, [s.bump]);

  if (!target || s.dragging && target === 'selection') return null;
  const sel = target === 'selection' ? studio.selected() : undefined;
  const auto = target === 'place' && s.heightAuto;
  const current = target === 'selection' ? sel?.box.z0 ?? 0 : auto ? s.ghostZ ?? 0 : s.buildZ;
  const z = drag ?? current;
  const max = ENGINE.maxBuildHeight;
  const pct = Math.max(0, Math.min(1, z / max));

  const zAt = (clientY: number) => {
    const r = trackRef.current!.getBoundingClientRect();
    const t = 1 - (clientY - r.top - 8) / Math.max(1, r.height - 16);
    const raw = Math.max(0, Math.min(1, t)) * max;
    return Math.round(raw / s.zSnap) * s.zSnap;
  };
  const onDown = (e: PointerEvent) => {
    e.stopPropagation();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    const v = zAt(e.clientY);
    setDrag(v);
    if (target === 'place') studio.setBuildZ(v);
  };
  const onMove = (e: PointerEvent) => {
    if (drag === null) return;
    const v = zAt(e.clientY);
    if (v === drag) return;
    setDrag(v);
    if (target === 'place') studio.setBuildZ(v);
  };
  const onUp = () => {
    if (drag === null) return;
    // a selected item moves once, on release, so a drag is one undo step
    if (target === 'selection') studio.moveSelectedTo(drag);
    setDrag(null);
  };

  return (
    <div class={`height-panel ${auto ? 'is-auto' : ''} ${shake ? 'shake' : ''}`} onPointerDown={(e) => e.stopPropagation()}>
      <IconButton icon={I.mdiArrowUpBold} label="升高 (PageUp)" size="sm" onClick={() => studio.nudgeHeight(1)} />
      <div class="height-val" aria-live="polite">{fmt(z)}</div>
      <div
        ref={trackRef}
        class="height-track"
        role="slider"
        aria-label="高度"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={z}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => setDrag(null)}
      >
        <div class="height-fill" style={{ height: `calc((100% - 16px) * ${pct})` }} />
        <div class="height-knob" style={{ top: `calc(8px + (100% - 16px) * ${1 - pct})` }} />
      </div>
      <IconButton icon={I.mdiArrowDownBold} label="降低 (PageDown)" size="sm" onClick={() => studio.nudgeHeight(-1)} />
      <Segmented
        label="高度間距"
        value={s.zSnap}
        options={ENGINE.zSnapOptions.map((v) => ({ value: v, text: SNAP_TEXT[v] ?? String(v), label: `高度間距 ${v}` }))}
        onChange={(v) => studio.setZSnap(v)}
      />
      {target === 'place' && <Toggle on={s.heightAuto} onChange={(v) => studio.setHeightAuto(v)} icon={I.mdiMagnet} label="自動貼合表面" />}
    </div>
  );
}
