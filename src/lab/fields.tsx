/** Lab form controls. Custom drawn (no native select / checkbox / radio), mouse + touch. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Icon } from '../ui/components/controls';
import { useDismiss } from '../ui/hooks';
import { mdiChevronDown, mdiCheck } from '@mdi/js';

const fmt = (v: number) => (Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : '');

/** Number with − / + steppers. Typing commits on blur / Enter; invalid text reverts. */
export function NumField({ label, icon, value, step = 1, min = -1e9, max = 1e9, onChange, suffix, disabled }: {
  label: string; icon?: string; value: number; step?: number; min?: number; max?: number; onChange: (v: number) => void; suffix?: string; disabled?: boolean;
}) {
  const [text, setText] = useState(fmt(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(fmt(value)); }, [value]);
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v * 1e6) / 1e6));
  const commit = () => {
    const v = Number(text.trim().replace(/[^\d.\-eE]/g, ''));
    if (text.trim() !== '' && Number.isFinite(v)) onChange(clamp(v));
    else setText(fmt(value));
  };
  const bump = (dir: number) => onChange(clamp(Math.round((value + dir * step) / step) * step));
  return (
    <label class={`lab-num ${disabled ? 'is-disabled' : ''}`} data-tip={label}>
      {icon ? <Icon path={icon} size={18} /> : <span class="lab-num-label">{label}</span>}
      <button type="button" class="lab-step" aria-label={`${label} 減少`} disabled={disabled || value <= min} onClick={() => bump(-1)}>
        <Icon path="M5 11h14v2H5z" size={14} />
      </button>
      <input
        class="lab-num-input"
        inputMode="decimal"
        aria-label={label}
        value={text}
        disabled={disabled}
        onFocus={() => { focused.current = true; }}
        onBlur={() => { focused.current = false; commit(); }}
        onInput={(e) => setText((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { (e.target as HTMLInputElement).blur(); }
          if (e.key === 'ArrowUp') { e.preventDefault(); bump(1); }
          if (e.key === 'ArrowDown') { e.preventDefault(); bump(-1); }
        }}
      />
      {suffix && <span class="lab-num-suffix">{suffix}</span>}
      <button type="button" class="lab-step" aria-label={`${label} 增加`} disabled={disabled || value >= max} onClick={() => bump(1)}>
        <Icon path="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z" size={14} />
      </button>
    </label>
  );
}

export function TextField({ label, value, onChange, placeholder, multiline, max = 80 }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean; max?: number;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const props = {
    class: 'text-input lab-text',
    'aria-label': label,
    placeholder: placeholder ?? label,
    value: text,
    maxLength: max,
    onInput: (e: Event) => { const v = (e.target as HTMLInputElement).value; setText(v); onChange(v); },
  };
  return multiline ? <textarea {...props} rows={3} /> : <input {...props} />;
}

/** Custom select: a button that opens a list. */
export function Picker<T extends string>({ label, value, options, onChange, icon }: {
  label: string; value: T; options: Array<{ value: T; text: string; color?: string }>; onChange: (v: T) => void; icon?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLDivElement>(null);
  useDismiss(open, ref, () => setOpen(false), btn);
  const cur = options.find((o) => o.value === value);
  return (
    <div class="lab-picker" ref={btn}>
      <button type="button" class="lab-picker-btn" aria-haspopup="listbox" aria-expanded={open} aria-label={label} data-tip={label} onClick={() => setOpen(!open)}>
        {icon && <Icon path={icon} size={18} />}
        {cur?.color && <span class="chip-dot" style={{ background: cur.color }} />}
        <span class="lab-picker-text">{cur?.text ?? ''}</span>
        <Icon path={mdiChevronDown} size={18} />
      </button>
      {open && (
        <div class="lab-picker-list" role="listbox" ref={ref}>
          {options.map((o) => (
            <button type="button" role="option" aria-selected={o.value === value} class={`lab-picker-item ${o.value === value ? 'is-on' : ''}`} onClick={() => { onChange(o.value); setOpen(false); }}>
              {o.color && <span class="chip-dot" style={{ background: o.color }} />}
              <span>{o.text}</span>
              {o.value === value && <Icon path={mdiCheck} size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Row({ children, class: cls }: { children: ComponentChildren; class?: string }) {
  return <div class={`lab-row ${cls ?? ''}`}>{children}</div>;
}

export function Group({ icon, title, children }: { icon?: string; title: string; children: ComponentChildren }) {
  return (
    <section class="lab-group" aria-label={title}>
      <h3 class="lab-group-title">{icon && <Icon path={icon} size={16} />}{title}</h3>
      {children}
    </section>
  );
}

/** Pill toggle with icon + short text (multi-select chips, replaces checkboxes). */
export function Chip({ on, onClick, children, icon, label }: { on: boolean; onClick: () => void; children?: ComponentChildren; icon?: string; label?: string }) {
  return (
    <button type="button" class={`chip lab-chip ${on ? 'is-on' : ''}`} aria-pressed={on} aria-label={label} data-tip={label} onClick={onClick}>
      {icon && <Icon path={icon} size={16} />}
      {children}
    </button>
  );
}

const PALETTE = [
  '#f2788f', '#f4a7b9', '#ef725d', '#f5cc55', '#f7e3a1', '#61bf9a', '#a8dcc3', '#6db9de',
  '#b8dcf0', '#ab91d2', '#d9c8ec', '#dba75c', '#a8754a', '#f7f1e6', '#e8d8c8', '#6b5b6e',
];

/** Colour: swatch button + palette popover + hex entry (no native colour input). */
export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(value);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLDivElement>(null);
  useDismiss(open, ref, () => setOpen(false), btn);
  useEffect(() => setText(value), [value]);
  const commit = (v: string) => {
    const t = v.trim().toLowerCase();
    const hex = /^#?[0-9a-f]{6}$/.test(t) ? (t.startsWith('#') ? t : `#${t}`) : null;
    if (hex) onChange(hex); else setText(value);
  };
  return (
    <div class="lab-color pop-anchor" ref={btn}>
      <button type="button" class="lab-color-btn" aria-label={label} data-tip={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class="swatch" style={{ background: value }} />
        <span class="lab-color-hex">{value}</span>
      </button>
      {open && (
        <div class="popover lab-color-pop" ref={ref}>
          <div class="lab-color-grid">
            {PALETTE.map((c) => (
              <button type="button" class={`swatch sm ${c === value ? 'is-on' : ''}`} aria-label={c} style={{ background: c }} onClick={() => { onChange(c); setOpen(false); }} />
            ))}
          </div>
          <input class="text-input lab-hex" aria-label={`${label}（色碼）`} value={text} maxLength={7}
            onInput={(e) => setText((e.target as HTMLInputElement).value)}
            onBlur={(e) => commit((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => { if (e.key === 'Enter') commit((e.target as HTMLInputElement).value); }} />
        </div>
      )}
    </div>
  );
}

/** Tag chips with a free text entry (stackTags, accepted tags). */
export function TagChips({ label, value, presets, onChange }: {
  label: string; value: string[]; presets: Array<{ id: string; name: string }>; onChange: (v: string[]) => void;
}) {
  const extra = value.filter((v) => !presets.some((p) => p.id === v));
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div class="lab-tags" role="group" aria-label={label}>
      {presets.map((p) => <Chip on={value.includes(p.id)} onClick={() => toggle(p.id)} label={p.id}>{p.name}</Chip>)}
      <TextField label={`${label}（其他，以逗號分隔）`} placeholder="其他標籤" value={extra.join(', ')} max={120}
        onChange={(v) => onChange([...value.filter((x) => presets.some((p) => p.id === x)), ...v.split(/[,，、\s]/).map((x) => x.trim()).filter((x) => /^[a-z0-9][a-z0-9_-]{0,31}$/i.test(x))])} />
    </div>
  );
}
