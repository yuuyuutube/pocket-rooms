/**
 * PHOTO MODE export. Re-rasterises furniture at a higher sprite resolution, hides
 * editing aids, extracts the world container and composes the chosen background.
 */
import { Rectangle } from 'pixi.js';
import { ENGINE } from '../engine/config';
import { gridToScreen } from '../engine/iso';
import type { RoomScene } from './scene';

export type PhotoCrop = 'auto' | 'view';

export interface PhotoOptions {
  scale: number;
  crop: PhotoCrop;
  /** CSS colour, or null for a transparent PNG. */
  background: string | null;
  /** Omit scenery for a cutout of the room; normal photos include it. */
  includeExterior?: boolean;
  /** Max output edge in px (GPU / memory guard). */
  maxEdge?: number;
}

const PAD = 28;

function frameFor(scene: RoomScene, crop: PhotoCrop, includeExterior = true): Rectangle | undefined {
  if (crop === 'view') {
    const r = scene.canvas.getBoundingClientRect();
    const a = scene.clientToWorld(r.left, r.top);
    const b = scene.clientToWorld(r.right, r.bottom);
    return new Rectangle(a.x, a.y, b.x - a.x, b.y - a.y);
  }
  const b = scene.contentBounds(includeExterior);
  if (!b) return undefined;
  return new Rectangle(b.left - PAD, b.top - PAD, b.right - b.left + PAD * 2, b.bottom - b.top + PAD * 2);
}

export function maxTextureSize(scene: RoomScene): number {
  const gl = (scene.app.renderer as unknown as { gl?: WebGLRenderingContext }).gl;
  const n = gl?.getParameter(gl.MAX_TEXTURE_SIZE) as number | undefined;
  return n && n > 0 ? n : 4096;
}

export async function capturePhoto(scene: RoomScene, opts: PhotoOptions): Promise<HTMLCanvasElement | undefined> {
  const frame = frameFor(scene, opts.crop, opts.includeExterior);
  if (!frame || frame.width < 2 || frame.height < 2) return undefined;
  const limit = Math.min(opts.maxEdge ?? 8192, maxTextureSize(scene));
  const scale = Math.max(0.1, Math.min(opts.scale, limit / frame.width, limit / frame.height));

  const prevRes = scene.resolution;
  const aids = scene.editAidsVisible;
  const exteriorVisible = scene.exteriorVisible;
  const prevScale = scene.world.scale.x;
  const prevPos = { x: scene.world.x, y: scene.world.y };
  const spriteRes = Math.min(4, Math.max(ENGINE.spriteResolution, Math.ceil(scale)));
  const resumeMotion = scene.freezeMotion();
  try {
    scene.setEditAidsVisible(false);
    await scene.whenLoaded(spriteRes);
    scene.resolution = spriteRes;
    scene.rerender();
    scene.setExteriorVisible(opts.includeExterior !== false);
    // render the world at identity so `frame` is in world px
    scene.world.scale.set(1);
    scene.world.position.set(0, 0);
    const out = scene.app.renderer.extract.canvas({ target: scene.world, frame, resolution: scale, antialias: true }) as HTMLCanvasElement;
    const W = Math.round(frame.width * scale);
    const H = Math.round(frame.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    if (opts.background) {
      ctx.fillStyle = opts.background;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.drawImage(out, 0, 0, W, H);
    return canvas;
  } finally {
    scene.world.scale.set(prevScale);
    scene.world.position.set(prevPos.x, prevPos.y);
    if (scene.resolution !== prevRes) {
      scene.resolution = prevRes;
      scene.rerender();
    }
    scene.setEditAidsVisible(aids);
    scene.setExteriorVisible(exteriorVisible);
    resumeMotion();
  }
}

/** The room's own bounds in world px (furniture, walls and optionally the scenery), padded. */
export function roomBox(scene: RoomScene, includeExterior = true, pad = PAD): { x: number; y: number; w: number; h: number } | undefined {
  const b = scene.contentBounds(includeExterior);
  if (!b) return undefined;
  // both walls hidden (photo setting) and no scenery: crop to the floor and what stands on it
  const room = scene.shownRoom;
  if (room && !room.wallData.left.visible && !room.wallData.right.visible && !(includeExterior && room.environmentSettings.exterior)) {
    const t = ENGINE.wallThickness;
    const floorTop = gridToScreen(-t, -t, 0).y - 4;
    const f = scene.furnitureBounds();
    b.top = Math.min(floorTop, f ? f.top : floorTop);
  }
  return { x: b.left - pad, y: b.top - pad, w: b.right - b.left + pad * 2, h: b.bottom - b.top + pad * 2 };
}

/** A screen (client) rectangle in world px. */
export function clientBoxToWorld(scene: RoomScene, r: { x: number; y: number; w: number; h: number }) {
  const a = scene.clientToWorld(r.x, r.y);
  const b = scene.clientToWorld(r.x + r.w, r.y + r.h);
  return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
}

/** A world box on screen (client px). */
export function worldBoxToClient(scene: RoomScene, b: { x: number; y: number; w: number; h: number }) {
  const a = scene.worldToClient({ x: b.x, y: b.y });
  const c = scene.worldToClient({ x: b.x + b.w, y: b.y + b.h });
  return { x: a.x, y: a.y, w: c.x - a.x, h: c.y - a.y };
}

/**
 * PHOTO STUDIO (STAGE 4.5): renders the world box `frame` into a transparent canvas of exactly
 * `w` × `h` px (the frame already has that aspect: nothing is stretched). Sprites are re-drawn
 * at a matching resolution; edit aids are hidden; the camera and the room are restored after.
 */
export async function renderRoomPicture(scene: RoomScene, frame: { x: number; y: number; w: number; h: number }, w: number, h: number, opts: { includeExterior?: boolean } = {}): Promise<HTMLCanvasElement> {
  const scale = w / frame.w;
  const prevRes = scene.resolution;
  const aids = scene.editAidsVisible;
  const exteriorVisible = scene.exteriorVisible;
  const prevScale = scene.world.scale.x;
  const prevPos = { x: scene.world.x, y: scene.world.y };
  const spriteRes = Math.min(4, Math.max(ENGINE.spriteResolution, Math.ceil(scale)));
  const resumeMotion = scene.freezeMotion();
  try {
    scene.setEditAidsVisible(false);
    await scene.whenLoaded(spriteRes);
    scene.resolution = spriteRes;
    scene.rerender();
    scene.setExteriorVisible(opts.includeExterior !== false);
    scene.world.scale.set(1);
    scene.world.position.set(0, 0);
    const out = scene.app.renderer.extract.canvas({ target: scene.world, frame: new Rectangle(frame.x, frame.y, frame.w, frame.h), resolution: scale, antialias: true }) as HTMLCanvasElement;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')!.drawImage(out, 0, 0, w, h);
    // free the extract canvas right away (large pictures)
    out.width = 0;
    out.height = 0;
    return canvas;
  } finally {
    scene.world.scale.set(prevScale);
    scene.world.position.set(prevPos.x, prevPos.y);
    if (scene.resolution !== prevRes) {
      scene.resolution = prevRes;
      scene.rerender();
    }
    scene.setEditAidsVisible(aids);
    scene.setExteriorVisible(exteriorVisible);
    resumeMotion();
  }
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), type, quality));
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function safeFileName(name: string) {
  return name.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60) || 'room';
}
