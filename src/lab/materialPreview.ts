/**
 * Floor / wallpaper preview: the draft material is registered under a private id and drawn by
 * the room engine's own backdrop renderer (same projection and wall geometry as ROOM STUDIO),
 * optionally next to real furniture for scale.
 */
import { ENGINE } from '../engine/config';
import { gridToScreen, type Vec2 } from '../engine/iso';
import { rotatedSize } from '../engine/geometry';
import { createRoom } from '../model/room';
import type { CustomMaterial } from '../model/types';
import { renderBackdrop, type Backdrop } from '../render/backdrop';
import { registerMaterial, unregisterMaterial } from '../art/materials';
import { customPaint } from '../art/customMaterials';
import { renderModel } from '../art/models';
import { proceduralArt } from '../art/furnitureArt';
import type { FurnitureCatalog } from '../data/catalog';

export type FloorLayout = '1' | '3' | '5' | 'room';
export type WallLayout = 'left' | 'right' | 'room';
export type Layout = FloorLayout | WallLayout;

const PREVIEW_ID = { floor: 'lab-preview-floor', wallpaper: 'lab-preview-wall' } as const;

interface Ref { id: string; x: number; y: number; z: number; rot: number; wall?: boolean }

export class MaterialView {
  ctx: CanvasRenderingContext2D;
  zoom = 1;
  centre: Vec2 = { x: 0, y: 0 };
  private bd?: { key: string; b: Backdrop; size: { w: number; d: number }; wallH: number };
  private raf = 0;
  private sprites = new Map<string, HTMLImageElement>();
  mat?: CustomMaterial;
  layout: Layout = '3';
  seams = true;
  private img?: ImageBitmap;
  private registered?: string;

  constructor(public canvas: HTMLCanvasElement, private catalog: FurnitureCatalog) {
    this.ctx = canvas.getContext('2d')!;
  }

  /** New material data or image (the image is decoded by the caller and shared). */
  set(mat: CustomMaterial, img: ImageBitmap | undefined, layout: Layout, seams: boolean) {
    const refit = layout !== this.layout || mat.kind !== this.mat?.kind || !this.bd;
    this.mat = mat;
    this.layout = layout;
    this.seams = seams;
    // re-register on every change: repeat / fit / image all live in the paint function
    this.img = img;
    if (img) {
      const id = PREVIEW_ID[mat.kind];
      if (this.registered && this.registered !== id) unregisterMaterial(this.registered);
      registerMaterial({ ...customPaint({ ...mat, id }, img), archived: true });
      this.registered = id;
    }
    this.bd = undefined;
    if (refit) requestAnimationFrame(() => this.fit());
    this.request();
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    if (this.registered) unregisterMaterial(this.registered);
    this.registered = undefined;
  }

  request() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); });
  }

  zoomAt(clientX: number, clientY: number, f: number) {
    const r = this.canvas.getBoundingClientRect();
    const wx = (clientX - r.left - r.width / 2) / this.zoom + this.centre.x;
    const wy = (clientY - r.top - r.height / 2) / this.zoom + this.centre.y;
    this.zoom = Math.min(8, Math.max(0.25, this.zoom * f));
    this.centre = { x: wx - (clientX - r.left - r.width / 2) / this.zoom, y: wy - (clientY - r.top - r.height / 2) / this.zoom };
    this.request();
  }

  pan(dx: number, dy: number) {
    this.centre = { x: this.centre.x - dx / this.zoom, y: this.centre.y - dy / this.zoom };
    this.request();
  }

  fit() {
    const b = this.backdrop();
    if (!b) return;
    const r = this.canvas.getBoundingClientRect();
    const walls = this.mat?.kind === 'wallpaper' || this.layout === 'room';
    if (!walls) {
      // floor only: frame the floor diamond, not the (empty) wall area of the backdrop
      const { w, d } = b.size;
      const span = (w + d) * 48;
      this.zoom = Math.min(6, Math.max(0.25, Math.min((r.width - 64) / span, (r.height - 150) / (span / 2 + 24))));
      const c = gridToScreen(w / 2, d / 2, 0);
      this.centre = { x: c.x, y: c.y + 6 };
    } else {
      const w = b.b.canvas.width / b.b.res, h = b.b.canvas.height / b.b.res;
      this.zoom = Math.min(6, Math.max(0.25, Math.min((r.width - 48) / w, (r.height - 150) / h)));
      this.centre = { x: b.b.originX + w / 2, y: b.b.originY + h / 2 + 20 / this.zoom };
    }
    this.request();
  }

  // ------------------------------------------------------------------ scene
  private room() {
    const m = this.mat!;
    const id = PREVIEW_ID[m.kind];
    const floorId = m.kind === 'floor' ? id : 'wood-light';
    const wallId = m.kind === 'wallpaper' ? id : 'cream-stripe';
    const n = this.layout === '1' ? 1 : this.layout === '3' ? 3 : this.layout === '5' ? 5 : this.layout === 'room' ? 6 : 4;
    const walls = m.kind === 'wallpaper' || this.layout === 'room';
    const room = createRoom('lab', n, n, {
      floorData: { tiles: Array(n * n).fill(floorId) },
      wallData: {
        left: { wallpaper: wallId, visible: walls && this.layout !== 'right' },
        right: { wallpaper: wallId, visible: walls && this.layout !== 'left' },
        height: ENGINE.wallHeight,
      },
    });
    return room;
  }

  private backdrop() {
    const m = this.mat;
    if (!m || !this.img) return undefined;
    const key = JSON.stringify([m.kind, m.assetId, m.repeat, m.fit, m.updatedAt, this.layout]);
    if (this.bd?.key !== key) {
      const room = this.room();
      this.bd = { key, b: renderBackdrop(room, 2), size: room.size, wallH: room.wallData.height };
    }
    return this.bd;
  }

  private refs(): Ref[] {
    if (this.layout !== 'room') return [];
    return [
      { id: 'mfr-round-table', x: 2.5, y: 2.5, z: 0, rot: 0 },
      { id: 'mfr-dining-chair', x: 2.5, y: 3.6, z: 0, rot: 2 },
      { id: 'mfr-big-plant', x: 4.5, y: 0.5, z: 0, rot: 0 },
      { id: 'mfr-window', x: 1.5, y: 0, z: 1.1, rot: 0, wall: true },
      { id: 'mfr-painting', x: 0, y: 2, z: 1.5, rot: 1, wall: true },
    ];
  }

  private sprite(defId: string, rot: number) {
    const def = this.catalog.get(defId);
    const proc = def && proceduralArt(def, undefined);
    if (!def || !proc) return undefined;
    const art = renderModel(proc.model, proc.params, rot);
    const k = `${defId}|${rot}`;
    let img = this.sprites.get(k);
    if (!img) {
      img = new Image();
      img.onload = () => this.request();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(art.svg);
      this.sprites.set(k, img);
    }
    return img.complete && img.naturalWidth ? { img, art, def } : undefined;
  }

  // ------------------------------------------------------------------ draw
  draw() {
    const cv = this.canvas;
    const r = cv.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, W, H);
    const b = this.backdrop();
    if (!b) return;
    const k = this.zoom * dpr;
    c.setTransform(k, 0, 0, k, W / 2 - this.centre.x * k, H / 2 - this.centre.y * k);
    c.imageSmoothingQuality = 'high';
    c.drawImage(b.b.canvas, b.b.originX, b.b.originY, b.b.canvas.width / b.b.res, b.b.canvas.height / b.b.res);

    const { w, d } = b.size;
    const P = gridToScreen;
    if (this.seams) {
      c.save();
      c.setLineDash([4 / this.zoom, 4 / this.zoom]);
      c.lineWidth = 1 / this.zoom;
      c.strokeStyle = 'rgba(40,130,210,0.55)';
      c.beginPath();
      if (this.mat!.kind === 'floor') {
        for (let i = 0; i <= w; i++) { const a = P(i, 0, 0), e = P(i, d, 0); c.moveTo(a.x, a.y); c.lineTo(e.x, e.y); }
        for (let j = 0; j <= d; j++) { const a = P(0, j, 0), e = P(w, j, 0); c.moveTo(a.x, a.y); c.lineTo(e.x, e.y); }
      } else {
        const hgt = b.wallH;
        if (this.layout !== 'left') for (let i = 0; i <= w; i++) { const a = P(i, 0, 0), e = P(i, 0, hgt); c.moveTo(a.x, a.y); c.lineTo(e.x, e.y); }
        if (this.layout !== 'right') for (let j = 0; j <= d; j++) { const a = P(0, j, 0), e = P(0, j, hgt); c.moveTo(a.x, a.y); c.lineTo(e.x, e.y); }
      }
      c.stroke();
      c.restore();
    }

    // reference furniture, back to front
    const items = this.refs().map((f) => {
      const s = this.sprite(f.id, f.rot);
      if (!s) return undefined;
      const fs = rotatedSize(s.def.footprint.w, s.def.footprint.d, f.rot);
      const cx = f.x + fs.w / 2, cy = f.y + fs.d / 2;
      return { s, at: P(cx, cy, f.z), depth: f.wall ? -1 : cx + cy };
    }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b2) => a.depth - b2.depth);
    for (const it of items) {
      c.drawImage(it.s.img, it.at.x - it.s.art.anchorX, it.at.y - it.s.art.anchorY, it.s.art.width, it.s.art.height);
    }
  }
}
