/**
 * Progressive lists (STAGE 4.7): long furniture lists render a first batch and grow as the end
 * of the scroll container comes near, so opening "all furniture" with 1000+ items neither
 * builds 1000+ DOM tiles nor decodes 1000+ thumbnails at once. Works for the horizontal
 * inventory rows and vertical grids alike.
 */
import { useEffect, useRef, useState } from 'preact/hooks';

export const LIST_STEP = 120;
/** Start rendering the next batch this many px before the end is reached. */
export const LIST_MARGIN = 600;

export interface ScrollBox { scrollLeft: number; scrollTop: number; clientWidth: number; clientHeight: number; scrollWidth: number; scrollHeight: number }

/** Is the end of the content (on the axis it scrolls along) within `margin` px of the view? */
export function nearEnd(b: ScrollBox, margin = LIST_MARGIN): boolean {
  const horizontal = b.scrollWidth - b.clientWidth > b.scrollHeight - b.clientHeight;
  return horizontal ? b.scrollLeft + b.clientWidth >= b.scrollWidth - margin : b.scrollTop + b.clientHeight >= b.scrollHeight - margin;
}

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (/(auto|scroll)/.test(`${s.overflowX} ${s.overflowY}`)) return p;
  }
  return null;
}

/**
 * Returns how many items to render and a ref for a sentinel element placed after them
 * (render it only while `more`). The limit starts again at `step` whenever `resetKey` changes
 * (another tab, a new search), never because an item changed.
 */
export function useProgressive(total: number, resetKey: unknown, step = LIST_STEP) {
  const [state, setState] = useState({ key: resetKey, limit: step });
  const limit = state.key === resetKey ? state.limit : step;
  if (state.key !== resetKey) setState({ key: resetKey, limit: step });
  const sentinel = useRef<HTMLElement>(null);
  const firstKey = useRef(resetKey);

  // A new list (tab, search) starts at its beginning, not at the old scroll offset.
  useEffect(() => {
    if (firstKey.current === resetKey) return;
    firstKey.current = resetKey;
    const box = scrollParent(sentinel.current);
    if (box) { box.scrollTop = 0; box.scrollLeft = 0; }
  }, [resetKey]);

  useEffect(() => {
    const box = scrollParent(sentinel.current);
    if (!box || limit >= total) return;
    const check = () => {
      if (nearEnd(box)) setState((s) => (s.key === resetKey ? { key: s.key, limit: s.limit + step } : s));
    };
    box.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    check(); // the first batch may not even fill the view
    return () => {
      box.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
    };
  }, [limit, total, resetKey]);

  return { limit: Math.min(limit, total), sentinel, more: limit < total };
}
