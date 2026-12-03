/**
 * Side-by-side rotation check: every rotation drawn by the same preview renderer, plus simple
 * consistency checks (anchor drop and visual height compared with the other rotations).
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Studio } from '../studio/studio';
import type { FurnitureDefinition, ImageView, Rotation } from '../model/types';
import { rotatedSize } from '../engine/geometry';
import { HALF_H } from '../engine/config';
import { resolveImageView } from '../art/furnitureArt';
import { assetUrl } from '../data/assets';
import { Icon } from '../ui/components/controls';
import * as I from '@mdi/js';
import { LabPreview } from './preview';
import type { ViewOpts } from './LabApp';

export interface RotationCheck { rot: Rotation; state: 'image' | 'mirror' | 'none'; notes: string[] }

/** Pure check over measured view sizes (image px) — exported for tests. */
export function checkRotations(def: FurnitureDefinition, sizes: Partial<Record<Rotation, { view: ImageView; w: number; h: number; mirror: boolean }>>): RotationCheck[] {
  const rots = (def.placementType === 'wall' ? [0, 1] : [0, 1, 2, 3]) as Rotation[];
  const tops = rots.map((r) => { const s = sizes[r]; return s ? s.view.anchor.y * s.view.scale : NaN; }).filter((v) => !Number.isNaN(v));
  const maxTop = Math.max(...tops);
  return rots.map((r) => {
    const s = sizes[r];
    if (!s) return { rot: r, state: 'none' as const, notes: [] };
    const notes: string[] = [];
    const fs = rotatedSize(def.footprint.w, def.footprint.d, r);
    const expectDrop = ((fs.w + fs.d) / 2) * HALF_H; // footprint centre -> front corner (world px)
    const drop = (s.h - s.view.anchor.y) * s.view.scale;
    if (Math.abs(drop - expectDrop) > Math.max(6, expectDrop * 0.25)) notes.push('錨點和占地前角差距較大');
    const top = s.view.anchor.y * s.view.scale;
    if (tops.length > 1 && top < maxTop * 0.8) notes.push('比其他方向矮');
    return { rot: r, state: s.mirror ? 'mirror' as const : 'image' as const, notes };
  });
}

function MiniPreview({ studio, def, variant, view, rot, on, onPick }: {
  studio: Studio; def: FurnitureDefinition; variant?: string; view: ViewOpts; rot: Rotation; on: boolean; onPick: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const pv = useRef<LabPreview>();
  useEffect(() => {
    const p = new LabPreview(ref.current!, studio.catalog);
    pv.current = p;
    return () => p.dispose();
  }, []);
  useEffect(() => {
    const p = pv.current!;
    p.set({ ...view, def, rot, variant, tests: [], refs: [], grid: false, anchor: true, handles: false, background: view.background === 'room' ? 'plain' : view.background });
    p.fit(28);
  }, [def, rot, variant, view.footprint, view.surfaces, view.collision, view.heightBox]);
  return (
    <button type="button" class={`lab-mini ${on ? 'is-on' : ''}`} aria-pressed={on} aria-label={`方向 ${rot}`} onClick={onPick}>
      <canvas ref={ref} />
    </button>
  );
}

export function RotationCompare({ studio, def, variant, view, cur, onPick }: {
  studio: Studio; def: FurnitureDefinition; variant?: string; view: ViewOpts; cur: Rotation; onPick: (r: Rotation) => void;
}) {
  const rots = (def.placementType === 'wall' ? [0, 1] : [0, 1, 2, 3]) as Rotation[];
  const [checks, setChecks] = useState<RotationCheck[]>([]);
  useEffect(() => {
    let live = true;
    void (async () => {
      const sizes: Parameters<typeof checkRotations>[1] = {};
      if (def.art.kind === 'image') {
        for (const r of rots) {
          const found = resolveImageView(def, variant, r);
          if (!found?.view.assetId) continue;
          const u = await assetUrl(found.view.assetId);
          if (!u) continue;
          const img = new Image();
          img.src = u;
          try { await img.decode(); } catch { continue; }
          sizes[r] = { view: found.view, w: img.naturalWidth, h: img.naturalHeight, mirror: found.flipX };
        }
      }
      if (live) setChecks(def.art.kind === 'image' ? checkRotations(def, sizes) : rots.map((r) => ({ rot: r, state: def.availableRotations.includes(r) ? 'image' : 'none', notes: [] })));
    })();
    return () => { live = false; };
  }, [def, variant]);
  return (
    <div class="lab-compare-strip" role="group" aria-label="所有方向">
      {rots.map((r) => {
        const c = checks.find((x) => x.rot === r);
        const none = c?.state === 'none';
        return (
          <div class={`lab-mini-cell ${none ? 'is-none' : ''}`}>
            {none ? (
              <button type="button" class={`lab-mini is-empty ${r === cur ? 'is-on' : ''}`} aria-label={`方向 ${r}：不提供`} onClick={() => onPick(r)}>
                <Icon path={I.mdiImageOff} size={26} />
              </button>
            ) : (
              <MiniPreview studio={studio} def={def} variant={variant} view={view} rot={r} on={r === cur} onPick={() => onPick(r)} />
            )}
            <span class="lab-mini-label">
              {r}
              {c?.state === 'mirror' && <Icon path={I.mdiFlipHorizontal} size={13} />}
              {!!c?.notes.length && <span class="lab-mini-warn" data-tip={c.notes.join('、')}><Icon path={I.mdiAlertOutline} size={13} /></span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}
