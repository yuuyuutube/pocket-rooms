/**
 * Renders the static part of a room (walls, floor, slab) into one canvas.
 * Flat material images are composed first and then projected with a single
 * affine transform per plane, so there are no seams between tiles.
 */
import { ENGINE, HALF_H, HALF_W } from '../engine/config';
import { gridToScreen } from '../engine/iso';
import { floorMaterial, wallMaterial } from '../art/materials';
import { lighten, rgba, shade } from '../art/color';
import type { RoomData } from '../model/types';

export interface Backdrop {
  canvas: HTMLCanvasElement;
  /** World px of the canvas' top-left corner. */
  originX: number;
  originY: number;
  res: number;
}

const ZP = ENGINE.zPx;
const SLAB_COLOR = '#d9b48a';
const BASEBOARD = '#c98d5e';

export function backdropBounds(room: RoomData) {
  const { w, d } = room.size;
  const H = room.wallData.height;
  const t = ENGINE.wallThickness;
  const left = gridToScreen(-t, d, 0).x - 4;
  const right = gridToScreen(w, -t, 0).x + 4;
  const top = gridToScreen(-t, -t, H).y - 4;
  const bottom = gridToScreen(w, d, -ENGINE.slabThickness).y + 4;
  return { left, right, top, bottom };
}

export function renderBackdrop(room: RoomData, res: number): Backdrop {
  const b = backdropBounds(room);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((b.right - b.left) * res);
  canvas.height = Math.ceil((b.bottom - b.top) * res);
  const ctx = canvas.getContext('2d')!;
  const base = () => ctx.setTransform(res, 0, 0, res, -b.left * res, -b.top * res);
  base();

  const { w, d } = room.size;
  const H = room.wallData.height;
  const t = ENGINE.wallThickness;
  const st = ENGINE.slabThickness;
  const showL = room.wallData.left.visible;
  const showR = room.wallData.right.visible;
  const P = (x: number, y: number, z: number) => gridToScreen(x, y, z);

  const poly = (pts: Array<{ x: number; y: number }>, fill: string, stroke?: string, lw = 1.5) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  };

  // ---- slab (front edges of the floor block)
  poly([P(0, d, 0), P(w, d, 0), P(w, d, -st), P(0, d, -st)], lighten(SLAB_COLOR, 0.05));
  poly([P(w, 0, 0), P(w, d, 0), P(w, d, -st), P(w, 0, -st)], shade(SLAB_COLOR, 0.18));
  poly([P(0, d, -st), P(w, d, -st), P(w, d, -st)], 'transparent');
  const slabLine = shade(SLAB_COLOR, 0.55);
  ctx.strokeStyle = slabLine;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const p of [P(0, d, 0), P(0, d, -st), P(w, d, -st), P(w, 0, -st), P(w, 0, 0)]) ctx.lineTo(p.x, p.y);
  ctx.stroke();
  ctx.beginPath();
  const c1 = P(w, d, 0), c2 = P(w, d, -st);
  ctx.moveTo(c1.x, c1.y);
  ctx.lineTo(c2.x, c2.y);
  ctx.strokeStyle = rgba(slabLine, 0.45);
  ctx.stroke();

  // ---- floor plan composed flat, then projected once
  const S = Math.max(16, Math.round(64 * res));
  const plan = document.createElement('canvas');
  plan.width = w * S;
  plan.height = d * S;
  const pc = plan.getContext('2d')!;
  for (let ty = 0; ty < d; ty++) {
    for (let tx = 0; tx < w; tx++) {
      const m = floorMaterial(room.floorData.tiles[ty * w + tx]);
      pc.save();
      pc.translate(tx * S, ty * S);
      pc.beginPath();
      pc.rect(0, 0, S, S);
      pc.clip();
      m.paint(pc, S, tx, ty);
      pc.restore();
    }
  }
  // soft contact shade along the walls
  const ao = S * 0.55;
  if (showR) {
    const g = pc.createLinearGradient(0, 0, 0, ao);
    g.addColorStop(0, 'rgba(70,40,60,0.22)');
    g.addColorStop(1, 'rgba(70,40,60,0)');
    pc.fillStyle = g;
    pc.fillRect(0, 0, w * S, ao);
  }
  if (showL) {
    const g = pc.createLinearGradient(0, 0, ao, 0);
    g.addColorStop(0, 'rgba(70,40,60,0.18)');
    g.addColorStop(1, 'rgba(70,40,60,0)');
    pc.fillStyle = g;
    pc.fillRect(0, 0, ao, d * S);
  }
  // floor: u -> x, v -> y
  ctx.setTransform(
    (HALF_W / S) * res, (HALF_H / S) * res,
    (-HALF_W / S) * res, (HALF_H / S) * res,
    -b.left * res, -b.top * res,
  );
  ctx.drawImage(plan, 0, 0);
  base();
  ctx.strokeStyle = shade(SLAB_COLOR, 0.5);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (const p of [P(0, d, 0), P(w, d, 0), P(w, 0, 0)]) ctx.lineTo(p.x, p.y);
  ctx.stroke();

  // ---- walls
  const WH = Math.round(H * ZP * (S / HALF_W) * 0.9);
  const strip = (len: number, mat: string) => {
    const c = document.createElement('canvas');
    c.width = len * S;
    c.height = WH;
    const cc = c.getContext('2d')!;
    const m = wallMaterial(mat);
    for (let i = 0; i < len; i++) {
      cc.save();
      cc.translate(i * S, 0);
      cc.beginPath();
      cc.rect(0, 0, S, WH);
      cc.clip();
      m.paint(cc, S, WH, i);
      cc.restore();
    }
    // baseboard + picture rail
    const bb = WH * (0.11 / H) * 1.1;
    cc.fillStyle = BASEBOARD;
    cc.fillRect(0, WH - bb, len * S, bb);
    cc.fillStyle = lighten(BASEBOARD, 0.25);
    cc.fillRect(0, WH - bb, len * S, bb * 0.18);
    cc.fillStyle = shade(BASEBOARD, 0.35);
    cc.fillRect(0, WH - bb * 0.12, len * S, bb * 0.12);
    cc.fillStyle = rgba('#ffffff', 0.35);
    cc.fillRect(0, 0, len * S, WH * 0.012);
    return c;
  };

  const wallLine = '#9b7458';
  if (showR) {
    // right wall: plane y = 0, u -> x, v -> down from top
    const img = strip(w, room.wallData.right.wallpaper);
    const top = P(0, 0, H);
    ctx.setTransform((HALF_W / S) * res, (HALF_H / S) * res, 0, ((H * ZP) / WH) * res, (top.x - b.left) * res, (top.y - b.top) * res);
    ctx.drawImage(img, 0, 0);
    base();
    poly([P(0, 0, H), P(w, 0, H), P(w, 0, 0), P(0, 0, 0)], rgba('#fff6e8', 0.06));
  }
  if (showL) {
    // left wall: plane x = 0, u -> y
    const img = strip(d, room.wallData.left.wallpaper);
    const top = P(0, 0, H);
    ctx.setTransform((-HALF_W / S) * res, (HALF_H / S) * res, 0, ((H * ZP) / WH) * res, (top.x - b.left) * res, (top.y - b.top) * res);
    ctx.drawImage(img, 0, 0);
    base();
    poly([P(0, 0, H), P(0, d, H), P(0, d, 0), P(0, 0, 0)], rgba('#3b2a4a', 0.09));
  }
  // wall caps and end faces (thickness)
  const cap = '#f7e9d6';
  if (showR) {
    poly([P(-(showL ? t : 0), -t, H), P(w, -t, H), P(w, 0, H), P(0, 0, H), ...(showL ? [P(-t, 0, H)] : [])], cap, wallLine);
    poly([P(w, -t, H), P(w, 0, H), P(w, 0, -st), P(w, -t, -st)], shade(cap, 0.2), wallLine);
  }
  if (showL) {
    poly([P(-t, -(showR ? t : 0), H), P(0, 0, H), P(0, d, H), P(-t, d, H)], cap, wallLine);
    poly([P(0, d, H), P(-t, d, H), P(-t, d, -st), P(0, d, -st)], lighten(cap, 0.02), wallLine);
  }
  // wall outlines
  ctx.strokeStyle = wallLine;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  if (showR) {
    ctx.beginPath();
    for (const p of [P(0, 0, 0), P(0, 0, H)]) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  return { canvas, originX: b.left, originY: b.top, res };
}
