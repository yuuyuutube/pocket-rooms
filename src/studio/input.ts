/**
 * Unified mouse + touch input on the scene canvas (Pointer Events).
 *  - 1 pointer: routed to the Studio (drag furniture, place, paint) or pans the camera.
 *  - 2 pointers: pinch zoom + pan (any running gesture is aborted).
 *  - wheel: zoom at cursor; space / middle / right button drag: pan.
 */
import type { Studio } from './studio';

interface Ptr { x: number; y: number; type: string }

export class InputController {
  private ptrs = new Map<number, Ptr>();
  private mode: 'none' | 'studio' | 'pan' | 'pinch' = 'none';
  private start = { x: 0, y: 0 };
  private moved = 0;
  private pinch?: { dist: number; cx: number; cy: number };
  space = false;

  constructor(private el: HTMLElement, private studio: Studio) {
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.cancel);
    el.addEventListener('pointerleave', this.leave);
    el.addEventListener('wheel', this.wheel, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private world(e: PointerEvent) {
    return this.studio.scene.clientToWorld(e.clientX, e.clientY);
  }

  private down = (e: PointerEvent) => {
    try { this.el.setPointerCapture?.(e.pointerId); } catch { /* synthetic or released pointer */ }
    this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    if (this.ptrs.size === 2) {
      this.studio.abortGesture();
      const [a, b] = [...this.ptrs.values()];
      this.mode = 'pinch';
      this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      return;
    }
    if (this.ptrs.size > 2) return;
    this.start = { x: e.clientX, y: e.clientY };
    this.moved = 0;
    if (e.button === 1 || e.button === 2 || this.space) {
      this.mode = 'pan';
      return;
    }
    if (e.button !== 0) return;
    const p = this.world(e);
    this.studio.trackPointer(p);
    const r = this.studio.pointerDown(p, { touch: e.pointerType !== 'mouse', shift: e.shiftKey });
    this.mode = r === 'drag' ? 'studio' : 'pan';
  };

  private move = (e: PointerEvent) => {
    const prev = this.ptrs.get(e.pointerId);
    if (!prev) {
      if (e.pointerType === 'mouse') {
        const p = this.world(e);
        this.studio.trackPointer(p);
        this.studio.hover(p);
      }
      return;
    }
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;
    this.moved = Math.max(this.moved, Math.hypot(e.clientX - this.start.x, e.clientY - this.start.y));
    if (this.mode === 'pinch' && this.ptrs.size >= 2 && this.pinch) {
      const [a, b] = [...this.ptrs.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      this.studio.scene.panBy(cx - this.pinch.cx, cy - this.pinch.cy);
      if (this.pinch.dist > 10) this.studio.scene.zoomAt(cx, cy, dist / this.pinch.dist);
      this.pinch = { dist, cx, cy };
      this.studio.viewChanged();
      return;
    }
    if (this.mode === 'pan') {
      this.studio.scene.panBy(dx, dy);
      this.studio.viewChanged();
      return;
    }
    if (this.mode === 'studio') {
      const p = this.world(e);
      this.studio.trackPointer(p);
      this.studio.pointerMove(p, this.moved);
    }
  };

  private up = (e: PointerEvent) => {
    if (!this.ptrs.has(e.pointerId)) return;
    this.ptrs.delete(e.pointerId);
    if (this.mode === 'pinch') {
      if (this.ptrs.size === 0) this.mode = 'none';
      return;
    }
    if (this.mode === 'studio') {
      this.studio.pointerUp(this.world(e), { touch: e.pointerType !== 'mouse' });
    } else if (this.mode === 'pan' && this.moved < 6 && e.button === 0) {
      this.studio.tap(this.world(e));
    }
    this.mode = 'none';
  };

  private cancel = (e: PointerEvent) => {
    this.ptrs.delete(e.pointerId);
    if (this.mode === 'studio') this.studio.abortGesture();
    if (this.ptrs.size === 0) this.mode = 'none';
  };

  private leave = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && !this.ptrs.size) this.studio.hoverLeave();
  };

  private wheelAcc = 0;

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    if (e.shiftKey && this.studio.heightTarget()) {
      // Shift + wheel: one height step per notch (browsers may report it as horizontal scroll)
      const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      this.wheelAcc += e.deltaMode === 1 ? d * 40 : d;
      if (Math.abs(this.wheelAcc) >= 50) {
        this.studio.nudgeHeight(this.wheelAcc < 0 ? 1 : -1);
        this.wheelAcc = 0;
      }
      return;
    }
    if (e.ctrlKey) {
      // trackpad pinch
      this.studio.scene.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.01));
    } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.5 && e.deltaMode === 0) {
      this.studio.scene.panBy(-e.deltaX, 0);
    } else {
      this.studio.scene.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016)));
    }
    this.studio.viewChanged();
  };
}
