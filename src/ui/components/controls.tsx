/**
 * Base controls. Everything is custom drawn (no native select / checkbox / radio / dialogs).
 * Icon-only buttons always carry aria-label + data-tip for the custom tooltip.
 */
import type { ComponentChildren, JSX } from 'preact';

export function Icon({ path, size = 22, stroke }: { path: string; size?: number; stroke?: boolean }) {
  return (
    <svg class="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {stroke ? (
        <path d={path} fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" />
      ) : (
        <path d={path} fill="currentColor" />
      )}
    </svg>
  );
}

type BtnProps = Omit<JSX.HTMLAttributes<HTMLButtonElement>, 'icon' | 'label'> & {
  icon: string;
  label: string;
  active?: boolean;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'default' | 'accent' | 'danger' | 'ghost';
  stroke?: boolean;
  disabled?: boolean;
};

export function IconButton({ icon, label, active, size = 'md', tone = 'default', stroke, class: cls, ...rest }: BtnProps) {
  const px = size === 'sm' ? 18 : size === 'lg' ? 28 : 22;
  return (
    <button
      type="button"
      class={`ibtn ibtn-${size} tone-${tone} ${active ? 'is-active' : ''} ${cls ?? ''}`}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      data-tip={label}
      {...rest}
    >
      <Icon path={icon} size={px} stroke={stroke} />
    </button>
  );
}

export function TextButton({ children, tone = 'default', ...rest }: JSX.HTMLAttributes<HTMLButtonElement> & { tone?: 'default' | 'accent' | 'danger'; disabled?: boolean }) {
  return (
    <button type="button" class={`tbtn tone-${tone}`} {...rest}>
      {children}
    </button>
  );
}

/** Segmented single choice (replaces radio groups). */
export function Segmented<T extends string | number>({ value, options, onChange, label }: {
  value: T;
  options: Array<{ value: T; icon?: string; text?: string; label: string; stroke?: boolean }>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div class="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          type="button"
          role="radio"
          aria-checked={o.value === value}
          aria-label={o.label}
          data-tip={o.label}
          class={`seg-item ${o.value === value ? 'is-on' : ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.icon ? <Icon path={o.icon} size={20} stroke={o.stroke} /> : <span class="seg-text">{o.text}</span>}
        </button>
      ))}
    </div>
  );
}

/** Toggle with an icon (replaces checkboxes). */
export function Toggle({ on, onChange, icon, label, stroke }: { on: boolean; onChange: (v: boolean) => void; icon: string; label: string; stroke?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      data-tip={label}
      class={`toggle ${on ? 'is-on' : ''}`}
      onClick={() => onChange(!on)}
    >
      <Icon path={icon} size={22} stroke={stroke} />
      <span class="toggle-pip" />
    </button>
  );
}

export function Stepper({ value, min, max, onChange, icon, label }: { value: number; min: number; max: number; onChange: (v: number) => void; icon: string; label: string }) {
  return (
    <div class="stepper" role="group" aria-label={label} data-tip={label}>
      <Icon path={icon} size={22} stroke />
      <button type="button" class="stepper-btn" aria-label={`${label} -`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
        <Icon path="M5 11h14v2H5z" size={16} />
      </button>
      <span class="stepper-val" aria-live="polite">{value}</span>
      <button type="button" class="stepper-btn" aria-label={`${label} +`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
        <Icon path="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z" size={16} />
      </button>
    </div>
  );
}

const CHECKER = 'conic-gradient(#ddd 25%, #fff 0 50%, #ddd 0 75%, #fff 0)';

/** Inline style for a colour swatch; #rrggbbaa colours are shown over a checkerboard. */
export function swatchStyle(color: string, size?: number): JSX.CSSProperties {
  const base: JSX.CSSProperties = size ? { width: size, height: size } : {};
  if (color === 'transparent') return base;
  if (/^#[0-9a-f]{8}$/i.test(color) && !/ff$/i.test(color)) {
    return { ...base, backgroundImage: `linear-gradient(${color}, ${color}), ${CHECKER}`, backgroundSize: '100% 100%, 10px 10px' };
  }
  return { ...base, background: color };
}

export function Swatches({ colors, value, onChange, label, size = 26 }: { colors: Array<{ id: string; color: string; label?: string }>; value?: string; onChange: (id: string) => void; label: string; size?: number }) {
  return (
    <div class="swatches" role="radiogroup" aria-label={label}>
      {colors.map((c) => (
        <button
          type="button"
          role="radio"
          aria-checked={c.id === value}
          aria-label={c.label ?? c.id}
          class={`swatch ${c.id === value ? 'is-on' : ''} ${c.color === 'transparent' ? 'is-clear' : ''}`}
          style={swatchStyle(c.color, size)}
          onClick={() => onChange(c.id)}
        />
      ))}
    </div>
  );
}

export function Panel({ children, class: cls, ...rest }: JSX.HTMLAttributes<HTMLDivElement> & { children: ComponentChildren }) {
  return (
    <div class={`panel ${cls ?? ''}`} {...rest}>
      {children}
    </div>
  );
}
