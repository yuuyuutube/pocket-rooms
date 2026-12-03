/**
 * Bar shown while placing a blueprint (§9.7): cover, rotate (only turns every item supports),
 * the list of items that cannot go here with the reason for each, notes (changed / archived
 * furniture), the library, close.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { useDismiss, useStudio } from '../hooks';
import { Icon, IconButton } from '../components/controls';
import { GROUP_REASON_TEXT } from '../../engine/group';
import { BlueprintCover, blueprintLibrary } from './common';
import * as I from '../icons';

const NOTE_TEXT = { changed: '家具在存藍圖之後改過', archived: '家具已封存' } as const;

export function BlueprintToolBar({ shake }: { shake: boolean }) {
  const [s, studio] = useStudio();
  const bp = studio.blueprint;
  const [pop, setPop] = useState<'problems' | 'notes' | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  useDismiss(!!pop, popRef, () => setPop(null), barRef);
  const pv = s.bpPreview;
  const problems = pv?.problems ?? [];
  const notes = pv?.notes ?? [];
  useEffect(() => { if ((pop === 'problems' && !problems.length) || (pop === 'notes' && !notes.length)) setPop(null); }, [problems.length, notes.length]);
  if (!bp || s.tool.kind !== 'blueprint') return null;
  const turnable = bp.rotations.length > 1;

  return (
    <div ref={barRef} class={`toolbar bp-toolbar ${shake ? 'shake' : ''}`}>
      {pop && (
        <div class="popover bar-pop sel-pop" ref={popRef}>
          <div class="sel-list">
            {pop === 'problems'
              ? problems.map((p) => (
                <div class="bp-issue is-bad" key={p.id + p.reason}>
                  <Icon path={I.mdiAlertCircleOutline} size={18} />
                  <b>{pv!.names[p.id] ?? '家具'}</b>
                  <span>{GROUP_REASON_TEXT[p.reason]}</span>
                </div>
              ))
              : notes.map((n) => (
                <div class="bp-issue" key={n.id + n.note}>
                  <Icon path={I.mdiInformationOutline} size={18} />
                  <b>{pv!.names[n.id] ?? '家具'}</b>
                  <span>{NOTE_TEXT[n.note]}</span>
                </div>
              ))}
          </div>
        </div>
      )}
      <span class="tool-thumb bp-thumb" data-tip={bp.name}><BlueprintCover bp={bp} catalog={studio.catalog} /></span>
      <IconButton
        icon={I.mdiRotateRight}
        label={turnable ? '旋轉 (R)' : '這個藍圖不能旋轉'}
        class={turnable ? '' : 'is-muted'}
        onClick={() => studio.rotateSelected()}
      />
      {problems.length > 0 && (
        <button type="button" class={`sel-count bp-chip is-bad ${pop === 'problems' ? 'is-on' : ''}`} aria-label="不能放的家具" data-tip="不能放的家具" aria-expanded={pop === 'problems'}
          onClick={() => setPop(pop === 'problems' ? null : 'problems')}>
          <Icon path={I.mdiAlertCircleOutline} size={20} /><b>{new Set(problems.map((p) => p.id)).size}</b>
        </button>
      )}
      {notes.length > 0 && (
        <button type="button" class={`sel-count bp-chip ${pop === 'notes' ? 'is-on' : ''}`} aria-label="注意事項" data-tip="注意事項" aria-expanded={pop === 'notes'}
          onClick={() => setPop(pop === 'notes' ? null : 'notes')}>
          <Icon path={I.mdiInformationOutline} size={20} /><b>{notes.length}</b>
        </button>
      )}
      <IconButton icon={I.mdiLayersTripleOutline} label="藍圖庫" onClick={() => blueprintLibrary.open(bp.id)} />
      <span class="bar-sep" />
      <IconButton icon={I.mdiClose} label="結束 (Esc)" tone="ghost" onClick={() => studio.setTool({ kind: 'select' })} />
    </div>
  );
}
