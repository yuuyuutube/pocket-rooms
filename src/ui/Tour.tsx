/**
 * Guided tour: dims the page, cuts a spotlight around the real control and explains it in a
 * small bubble next to it. Shown once on the first visit; the help button replays it.
 * The overlay swallows every pointer / wheel event so nothing changes underneath.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { IconButton } from './components/controls';
import * as I from './icons';

export interface TourStep {
  /** CSS selectors; the spotlight wraps all of them. None = centred bubble, no spotlight. */
  target?: string[];
  text: string;
}

export const TOUR_STEPS: TourStep[] = [
  { text: '這是你的房間。拖曳空白處移動畫面，滾輪或雙指縮放。' },
  { target: ['.inventory'], text: '家具收藏欄。點一下家具再點房間就能擺放，也可以直接拖進房間。' },
  { target: ['.inv-tab-scroll'], text: '依分類、新品、最近使用、最愛和主題系列找家具；地板、壁紙和外景也在這裡。' },
  { target: ['.inv-collection'], text: '家具收藏圖鑑：大圖瀏覽全部家具和系列型錄，查看每件家具用在哪些房間。' },
  { text: '點選房間裡的家具：拖曳移動，旁邊的工具列可以旋轉、複製、換顏色或刪除。' },
  { target: ['.topbar [aria-label^="復原"]', '.topbar [aria-label^="重做"]'], text: '復原與重做（Ctrl+Z / Ctrl+Shift+Z）。' },
  { target: ['.topbar [aria-label="模式"]'], text: '編輯與瀏覽。瀏覽模式會收起工具，只欣賞房間。' },
  { target: ['.topbar [aria-label="拍照"]'], text: '拍照：隱藏介面輸出高解析度圖片，也可以設為房間封面。' },
  { target: ['.topbar [aria-label^="家具工坊"]'], text: '家具工坊：用自己的圖片做家具、地板和壁紙。' },
  { target: ['.topbar [aria-label="房間設定"]'], text: '房間大小、左右牆、格線和背景色。' },
  { target: ['.room-home'], text: '我的房間們：所有房間的收藏冊。分類、最愛、快照、複製、匯出，也在這裡建立新房間。' },
  { target: ['.zoombar'], text: '縮放與置中。想再看一次說明，按這裡的問號。' },
];

interface Rect { x: number; y: number; w: number; h: number }
const PAD = 6;
const GAP = 14;
const MARGIN = 12;

function measure(step: TourStep | undefined): Rect | null {
  if (!step?.target) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const sel of step.target) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom);
  }
  if (x0 === Infinity) return null;
  return { x: x0 - PAD, y: y0 - PAD, w: x1 - x0 + PAD * 2, h: y1 - y0 + PAD * 2 };
}

const same = (a: Rect | null, b: Rect | null) =>
  a === b || (!!a && !!b && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5);

export function Tour({ steps, onClose }: { steps: TourStep[]; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [view, setView] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [box, setBox] = useState({ w: 0, h: 0 });
  const bubbleRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLDivElement>(null);
  const step = steps[i];
  const last = i === steps.length - 1;

  const go = (n: number) => { if (n >= 0 && n < steps.length) setI(n); };
  const next = () => (last ? onClose() : go(i + 1));

  // follow the target every frame (layout can move: inventory opening, window resize, fonts)
  useEffect(() => {
    let raf = 0;
    let prev: Rect | null = null;
    const tick = () => {
      const r = measure(step);
      if (!same(r, prev)) { prev = r; setRect(r); }
      if (window.innerWidth !== view.w || window.innerHeight !== view.h) setView({ w: window.innerWidth, h: window.innerHeight });
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [step, view]);

  useLayoutEffect(() => {
    const b = bubbleRef.current;
    if (b) setBox({ w: b.offsetWidth, h: b.offsetHeight });
  }, [i, view.w]);

  useEffect(() => { nextRef.current?.querySelector('button')?.focus({ preventScroll: true }); }, [i]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' || e.key === 'Enter') next();
      else if (e.key === 'ArrowLeft') go(i - 1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  // bubble placement: below the target, else above, else beside; always inside the viewport
  let left = (view.w - box.w) / 2;
  let top = (view.h - box.h) / 2;
  let arrow: { side: 'top' | 'bottom'; x: number } | null = null;
  if (rect) {
    const cx = rect.x + rect.w / 2;
    left = Math.min(Math.max(cx - box.w / 2, MARGIN), view.w - box.w - MARGIN);
    const below = rect.y + rect.h + GAP;
    const above = rect.y - GAP - box.h;
    if (below + box.h <= view.h - MARGIN) { top = below; arrow = { side: 'top', x: cx - left }; }
    else if (above >= MARGIN) { top = above; arrow = { side: 'bottom', x: cx - left }; }
    else top = Math.min(Math.max(rect.y + rect.h / 2 - box.h / 2, MARGIN), view.h - box.h - MARGIN);
    if (arrow) arrow.x = Math.min(Math.max(arrow.x, 22), box.w - 22);
  }
  const spot = rect ?? { x: view.w / 2, y: view.h / 2, w: 0, h: 0 };

  return (
    <div
      class="tour"
      role="dialog"
      aria-modal="true"
      aria-label="說明"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div class={`tour-spot ${rect ? '' : 'is-none'}`} style={{ left: spot.x, top: spot.y, width: spot.w, height: spot.h }} />
      <div
        ref={bubbleRef}
        class="tour-bubble"
        style={{ left, top, visibility: box.w ? 'visible' : 'hidden' }}
      >
        {arrow && <span class={`tour-arrow is-${arrow.side}`} style={{ left: arrow.x }} />}
        <IconButton icon={I.mdiClose} label="略過說明" size="sm" tone="ghost" class="tour-close" onClick={onClose} />
        <p class="tour-text" aria-live="polite">{step.text}</p>
        <div class="tour-foot">
          <div class="tour-dots" aria-label={`${i + 1} / ${steps.length}`}>
            {steps.map((_, k) => (
              <button type="button" class={`tour-dot ${k === i ? 'is-on' : ''}`} aria-label={`第 ${k + 1} 步`} onClick={() => go(k)} />
            ))}
          </div>
          {i > 0 && <IconButton icon={I.mdiArrowLeft} label="上一步" size="sm" onClick={() => go(i - 1)} />}
          <div ref={nextRef}>
            <IconButton icon={last ? I.mdiCheck : I.mdiArrowRight} label={last ? '完成' : '下一步'} size="sm" tone="accent" onClick={next} />
          </div>
        </div>
      </div>
    </div>
  );
}
