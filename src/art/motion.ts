import type { FurnitureAnimation } from '../model/types';

export function motionFrame(animation: FurnitureAnimation | null | undefined, timeMs: number, reduced = false): number {
  if (!animation || reduced || animation.frames < 2 || animation.fps <= 0 || !Number.isFinite(timeMs)) return 0;
  return Math.floor(Math.max(0, timeMs) * animation.fps / 1000) % animation.frames;
}
export function frameParams(params: Record<string, string>, animation: FurnitureAnimation | null | undefined, frame = 0) {
  return animation ? { ...params, __frame: String(Math.max(0, Math.floor(frame)) % animation.frames) } : params;
}
