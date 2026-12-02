import { ENGINE, HALF_H, HALF_W } from './config';

/**
 * Coordinate systems
 *  - Grid / world: x (floor axis 1, screen right-down), y (floor axis 2, screen left-down), z (up).
 *    Units are tiles (x, y) and height units (z). The room occupies [0,w] x [0,d].
 *  - Screen (world px): the un-transformed Pixi world container space.
 *    Camera pan/zoom is applied on top and never leaks into these functions.
 */
export interface Vec2 { x: number; y: number }
export interface Vec3 { x: number; y: number; z: number }

export function gridToScreen(x: number, y: number, z = 0): Vec2 {
  return { x: (x - y) * HALF_W, y: (x + y) * HALF_H - z * ENGINE.zPx };
}

export const worldToScreen = (p: Vec3): Vec2 => gridToScreen(p.x, p.y, p.z);

/** Inverse projection onto the horizontal plane at height z. */
export function screenToGrid(sx: number, sy: number, z = 0): Vec2 {
  const syz = sy + z * ENGINE.zPx;
  const a = sx / HALF_W; // x - y
  const b = syz / HALF_H; // x + y
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

/** Back walls: 'right' is the plane y = 0 (spans x), 'left' is the plane x = 0 (spans y). */
export type WallSide = 'left' | 'right';

/** Projects a screen point onto a back wall plane. `along` is x for the right wall, y for the left wall. */
export function screenToWall(sx: number, sy: number, side: WallSide): { along: number; z: number } {
  if (side === 'right') {
    const x = sx / HALF_W;
    return { along: x, z: (x * HALF_H - sy) / ENGINE.zPx };
  }
  const y = -sx / HALF_W;
  return { along: y, z: (y * HALF_H - sy) / ENGINE.zPx };
}

export function snap(v: number, step: number): number {
  return Math.round(v / step) * step;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Screen-space bounding rect of a 3D axis aligned box. */
export function boxScreenRect(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  const left = (x0 - y1) * HALF_W;
  const right = (x1 - y0) * HALF_W;
  const top = (x0 + y0) * HALF_H - z1 * ENGINE.zPx;
  const bottom = (x1 + y1) * HALF_H - z0 * ENGINE.zPx;
  return { left, right, top, bottom };
}
