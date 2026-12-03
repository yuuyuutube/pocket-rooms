/** Blueprint text fields shared by the save sheet and the library detail sheet. */
import { useState } from 'preact/hooks';
import { BLUEPRINT_CATEGORIES, BLUEPRINT_LIMITS, type BlueprintCategory } from '../../model/blueprint';
import { Icon } from '../components/controls';
import { toast } from '../components/overlays';
import { BP_CATEGORY_ICON } from './common';
import * as I from '../icons';

export function CategoryPicker({ value, onChange }: { value: BlueprintCategory; onChange: (c: BlueprintCategory) => void }) {
  return (
    <div class="chip-row" role="radiogroup" aria-label="分類">
      {BLUEPRINT_CATEGORIES.map((c) => (
        <button type="button" key={c.id} role="radio" aria-checked={value === c.id} class={`chip ${value === c.id ? 'is-on' : ''}`} onClick={() => onChange(c.id)}>
          <Icon path={BP_CATEGORY_ICON[c.id]} size={16} />{c.name}
        </button>
      ))}
    </div>
  );
}

export function TagEditor({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const [tag, setTag] = useState('');
  const add = () => {
    const t = tag.trim().slice(0, BLUEPRINT_LIMITS.tag);
    setTag('');
    if (!t || tags.includes(t)) return;
    if (tags.length >= BLUEPRINT_LIMITS.tags) return toast(`最多 ${BLUEPRINT_LIMITS.tags} 個標籤`);
    onChange([...tags, t]);
  };
  return (
    <div class="chip-row" aria-label="標籤">
      {tags.map((t) => (
        <span class="chip is-tag" key={t}>
          <Icon path={I.mdiTagOutline} size={14} />{t}
          <button type="button" class="chip-x" aria-label={`移除標籤 ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))}><Icon path={I.mdiClose} size={14} /></button>
        </span>
      ))}
      <form class="tag-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <Icon path={I.mdiTagOutline} size={16} />
        <input class="tag-input" value={tag} maxLength={BLUEPRINT_LIMITS.tag} placeholder="新增標籤" aria-label="新增標籤"
          onInput={(e) => setTag((e.target as HTMLInputElement).value)} onBlur={add} />
      </form>
    </div>
  );
}

/** Small numeric stepper (custom origin coordinates). */
export function NumStep({ value, step, min, max, onChange, icon, label, stroke }: { value: number; step: number; min: number; max: number; onChange: (v: number) => void; icon: string; label: string; stroke?: boolean }) {
  const set = (v: number) => onChange(Math.round(Math.max(min, Math.min(max, v)) * 1000) / 1000);
  return (
    <div class="num-step" role="group" aria-label={label} data-tip={label}>
      <Icon path={icon} size={18} stroke={stroke} />
      <button type="button" aria-label={`${label} 減少`} disabled={value <= min} onClick={() => set(value - step)}><Icon path={I.mdiMinus} size={16} /></button>
      <span class="num-val">{+value.toFixed(3)}</span>
      <button type="button" aria-label={`${label} 增加`} disabled={value >= max} onClick={() => set(value + step)}><Icon path={I.mdiPlus} size={16} /></button>
    </div>
  );
}
