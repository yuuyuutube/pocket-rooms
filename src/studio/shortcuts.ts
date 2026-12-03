import type { Studio } from './studio';
import type { InputController } from './input';

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

/** Global keyboard shortcuts. Ignored while typing or while a dialog is open. */
export function installShortcuts(studio: Studio, input: InputController, isBlocked: () => boolean) {
  const down = (e: KeyboardEvent) => {
    if (isTyping(e.target) || isBlocked()) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (k === ' ') {
      input.space = true;
      e.preventDefault();
      return;
    }
    if (mod && k === 'z') {
      e.preventDefault();
      if (e.shiftKey) studio.redo();
      else studio.undo();
      return;
    }
    if (mod && k === 'y') {
      e.preventDefault();
      studio.redo();
      return;
    }
    if (mod && k === 's') {
      e.preventDefault();
      void studio.saveNow();
      return;
    }
    if (mod && k === 'd') {
      e.preventDefault();
      if (studio.state.mode === 'edit') studio.duplicateSelected();
      return;
    }
    if (mod && k === 'a' && studio.state.mode === 'edit' && !studio.state.photo) {
      e.preventDefault();
      studio.selectAll();
      return;
    }
    if (mod && k === 'g' && studio.state.mode === 'edit' && !studio.state.photo) {
      e.preventDefault();
      if (e.shiftKey) studio.ungroup();
      else studio.makeGroup();
      return;
    }
    if (mod || e.altKey) return;
    if (studio.state.mode !== 'edit' || studio.state.photo) {
      if (k === 'escape' && studio.state.photo) studio.setPhoto(false);
      return;
    }
    if (k === 'r') {
      e.preventDefault();
      studio.rotateSelected();
    } else if (k === 'delete' || k === 'backspace') {
      e.preventDefault();
      void studio.deleteSelected();
    } else if (k === 'escape') {
      studio.escape();
    } else if (k === 'g') {
      studio.toggleGrid();
    } else if (k === 'i') {
      studio.togglePick();
    } else if (k === 'enter' && studio.state.array) {
      e.preventDefault();
      studio.applyArray(studio.state.array.bad > 0);
    } else if (k === 'pageup' || k === 'pagedown') {
      e.preventDefault();
      studio.nudgeHeight(k === 'pageup' ? 1 : -1);
    }
  };
  const up = (e: KeyboardEvent) => {
    if (e.key === ' ') input.space = false;
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', () => (input.space = false));
}
