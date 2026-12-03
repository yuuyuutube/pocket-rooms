/**
 * Custom dialogs (confirm / alert / prompt), toasts and the hover tooltip.
 * Promise based so non-UI code can ask questions without native dialogs.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { TextButton } from './controls';

type DialogReq =
  | { kind: 'confirm'; message: string; ok: string; cancel?: string; danger?: boolean; resolve: (v: boolean) => void }
  | { kind: 'alert'; message: string; ok?: string; resolve: (v: boolean) => void }
  | { kind: 'prompt'; message?: string; value: string; ok: string; placeholder?: string; resolve: (v: string | null) => void }
  | { kind: 'choose'; message: string; detail?: string[]; options: ChooseOption[]; resolve: (v: string | null) => void };

export interface ChooseOption { id: string; text: string; tone?: 'accent' | 'danger' | 'default' }

let pushDialog: (d: DialogReq) => void = () => {};
let pushToast: (msg: string) => void = () => {};
let openCount = 0;

export const dialogs = {
  confirm: (o: { message: string; ok: string; cancel?: string; danger?: boolean }) =>
    new Promise<boolean>((resolve) => pushDialog({ kind: 'confirm', ...o, resolve })),
  alert: (message: string, ok?: string) => new Promise<boolean>((resolve) => pushDialog({ kind: 'alert', message, ok, resolve })),
  prompt: (o: { message?: string; value: string; ok: string; placeholder?: string }) =>
    new Promise<string | null>((resolve) => pushDialog({ kind: 'prompt', ...o, resolve })),
  /** Several labelled choices (custom drawn); resolves with the chosen id or null when dismissed. */
  choose: (o: { message: string; detail?: string[]; options: ChooseOption[] }) =>
    new Promise<string | null>((resolve) => pushDialog({ kind: 'choose', ...o, resolve })),
  isOpen: () => openCount > 0,
};

export const toast = (msg: string) => pushToast(msg);

export function DialogHost() {
  const [queue, setQueue] = useState<DialogReq[]>([]);
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  pushDialog = (d) => setQueue((q) => [...q, d]);
  const cur = queue[0];
  openCount = queue.length;

  useEffect(() => {
    if (!cur) return;
    if (cur.kind === 'prompt') {
      setText(cur.value);
      setTimeout(() => { inputRef.current?.focus(); inputRef.current?.select(); }, 30);
    } else setTimeout(() => okRef.current?.focus(), 30);
  }, [cur]);

  if (!cur) return null;
  const close = (v: boolean) => {
    if (cur.kind === 'prompt') cur.resolve(v ? text.trim() || null : null);
    else if (cur.kind === 'choose') cur.resolve(null);
    else cur.resolve(v);
    setQueue((q) => q.slice(1));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(false); }
    if (e.key === 'Enter' && cur.kind === 'prompt') { e.preventDefault(); close(true); }
  };
  return (
    <div class="modal-back" onPointerDown={(e) => e.target === e.currentTarget && close(false)} onKeyDown={onKey}>
      <div class="dialog" role="dialog" aria-modal="true">
        {cur.message && <p class="dialog-msg">{cur.message}</p>}
        {cur.kind === 'choose' && cur.detail?.length ? <ul class="dialog-detail">{cur.detail.map((d) => <li>{d}</li>)}</ul> : null}
        {cur.kind === 'prompt' && (
          <input
            ref={inputRef}
            class="text-input"
            value={text}
            maxLength={40}
            placeholder={cur.placeholder}
            onInput={(e) => setText((e.target as HTMLInputElement).value)}
          />
        )}
        {cur.kind === 'choose' ? (
          <div class="dialog-choices">
            {cur.options.map((o, i) => (
              <button ref={i === 0 ? okRef : undefined} type="button" class={`tbtn tone-${o.tone ?? 'default'}`}
                onClick={() => { cur.resolve(o.id); setQueue((q) => q.slice(1)); }}>{o.text}</button>
            ))}
            <TextButton onClick={() => close(false)}>取消</TextButton>
          </div>
        ) : (
        <div class="dialog-actions">
          {cur.kind !== 'alert' && <TextButton onClick={() => close(false)}>{cur.kind === 'confirm' && cur.cancel ? cur.cancel : '取消'}</TextButton>}
          <button ref={okRef} type="button" class={`tbtn ${cur.kind === 'confirm' && cur.danger ? 'tone-danger' : 'tone-accent'}`} onClick={() => close(true)}>
            {cur.ok ?? '好'}
          </button>
        </div>
        )}
      </div>
    </div>
  );
}

export function ToastHost() {
  const [items, setItems] = useState<Array<{ id: number; msg: string }>>([]);
  pushToast = (msg) => {
    const id = Math.random();
    setItems((l) => [...l, { id, msg }]);
    setTimeout(() => setItems((l) => l.filter((x) => x.id !== id)), 2600);
  };
  return (
    <div class="toasts" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} class="toast">{t.msg}</div>
      ))}
    </div>
  );
}

/** Tooltip for [data-tip] elements, mouse only (touch users get aria labels / long press). */
export function TooltipHost() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null);
  useEffect(() => {
    let timer = 0;
    let current: Element | null = null;
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const el = (e.target as Element | null)?.closest?.('[data-tip]') ?? null;
      if (el === current) return;
      current = el;
      window.clearTimeout(timer);
      setTip(null);
      if (!el) return;
      timer = window.setTimeout(() => {
        const r = el.getBoundingClientRect();
        const below = r.top < 70;
        setTip({ text: el.getAttribute('data-tip') ?? '', x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below });
      }, 380);
    };
    const hide = () => { window.clearTimeout(timer); current = null; setTip(null); };
    window.addEventListener('pointerover', over);
    window.addEventListener('pointerdown', hide, true);
    window.addEventListener('wheel', hide, { passive: true });
    return () => {
      window.removeEventListener('pointerover', over);
      window.removeEventListener('pointerdown', hide, true);
      window.removeEventListener('wheel', hide);
    };
  }, []);
  if (!tip || !tip.text) return null;
  const left = Math.max(8, Math.min(window.innerWidth - 8, tip.x));
  return (
    <div class={`tooltip ${tip.below ? 'is-below' : ''}`} style={{ left, top: tip.y }} role="tooltip">
      {tip.text}
    </div>
  );
}
