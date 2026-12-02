import { createContext } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import type { Studio, StudioState } from '../studio/studio';

export const StudioCtx = createContext<Studio | null>(null);

export function useStudio(): [StudioState, Studio] {
  const studio = useContext(StudioCtx)!;
  const [state, setState] = useState(studio.state);
  useEffect(() => {
    setState(studio.state);
    const off = studio.subscribe(() => setState(studio.state));
    return () => { off(); };
  }, [studio]);
  return [state, studio];
}

/** Re-renders the component on window resize (floating UI). */
export function useViewport() {
  const [, set] = useState(0);
  useEffect(() => {
    const on = () => set((n) => n + 1);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
}

/** Closes a popover on outside pointerdown / Escape. */
export function useDismiss(open: boolean, ref: { current: HTMLElement | null }, close: () => void, ignore?: { current: HTMLElement | null }) {
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || ignore?.current?.contains(t)) return;
      close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [open]);
}
