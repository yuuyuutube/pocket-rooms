/**
 * Lab preview: a Canvas 2D view that uses the engine's projection, rotation and anchor rules.
 * The item stands in a small virtual room, so floor, walls and reference objects line up
 * exactly as they will in ROOM STUDIO.
 */
import { ENGINE } from '../engine/config';
import { gridToScreen, screenToGrid, type Vec2 } from '../engine/iso';
import { rotateLocalRect, rotatedSize, localCollisionBoxes, isSpatial, unrotateLocalPoint } from '../engine/geometry';
import { renderModel } from '../art/models';
import { proceduralArt, resolveImageView } from '../art/furnitureArt';
import { assetUrl } from '../data/assets';
import { createRoom } from '../model/room';
import { renderBackdrop } from '../render/backdrop';
import type { FurnitureDefinition, Rotation } from '../model/types';
import type { FurnitureCatalog } from '../data/catalog';

export type RefId = 'cube' | 'plate' | 'chair' | 'table' | 'sofa' | 'cup' | 'wall' | 'door';
export const REFS: Array<{ id: RefId; name: string; def?: string }> = [
  { id: 'cube', name: '1×1×1 方塊', def: 'blk-cube' },
  { id: 'plate', name: '薄板', def: 'blk-plate' },
  { id: 'chair', name: '椅子', def: 'mfr-dining-chair' },
  { id: 'table', name: '桌子', def: 'mfr-round-table' },
  { id: 'sofa', name: '沙發', def: 'mfr-loveseat' },
  { id: 'cup', name: '杯子', def: 'mfr-coffee-cup' },
  { id: 'wall', name: '牆面' },
  { id: 'door', name: '門框' },
];

export interface PreviewOptions {
  def: FurnitureDefinition;
  rot: Rotation;
  variant?: string;
  grid: boolean;
  footprint: boolean;
  collision: boolean;
  anchor: boolean;
  surfaces: boolean;
  heightBox: boolean;
  refs: RefId[];
  background: 'check' | 'plain' | 'room';
  floor: string;
  wallpaper: string;
  /** Test objects standing on the item's surfaces. */
  tests: Array<{ surfaceId: string; defId: string; x: number; y: number }>;
  /** Highlighted surface id. */
  activeSurface?: string;
  /** Building height platform shown under spatial items. */
  elevation: number;
  /** Highlighted collision volume (index into the editable list). */
  activeVolume?: number;
  /** false: no image handles (small side-by-side previews). */
  handles?: boolean;
}

interface Sprite { img: CanvasImageSource; w: number; h: number; ax: number; ay: number; flip: boolean }

const ROOM_N = 7;
const imgCache = new Map<string, Promise<HTMLImageElement>>();
const loaded = new Map<string, HTMLImageElement>();

function load(src: string): HTMLImageElement | undefined {
  const hit = loaded.get(src);
  if (hit) return hit;
  if (!imgCache.has(src)) {
    imgCache.set(src, new Promise((ok, fail) => {
      const i = new Image();
      i.onload = () => { loaded.set(src, i); ok(i); for (const f of onLoad) f(); };
      i.onerror = () => fail(new Error('preview image'));
      i.src = src;
    }));
  }
  return undefined;
}
const onLoad = new Set<() => void>();

const svgSrc = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);

export class LabPreview {
  ctx: CanvasRenderingContext2D;
  zoom = 1.6;
  /** World point at the canvas centre. */
  centre: Vec2 = { x: 0, y: -40 };
  opts?: PreviewOptions;
  private backdrop?: { key: string; canvas: HTMLCanvasElement; x: number; y: number; res: number };
  private assetSrc = new Map<string, string>();
  /** Last drawn item rect (world px) for hit tests. */
  itemRect?: { x: number; y: number; w: number; h: number };
  anchorWorld: Vec2 = { x: 0, y: 0 };
  private raf = 0;
  private wake = () => this.request();
  /** Test objects as drawn (world px rects) for hit tests. */
  private testRects: Array<{ i: number; x: number; y: number; w: number; h: number }> = [];

  constructor(public canvas: HTMLCanvasElement, private catalog: FurnitureCatalog) {
    this.ctx = canvas.getContext('2d')!;
    onLoad.add(this.wake);
  }

  set(opts: PreviewOptions) {
    this.opts = opts;
    this.request();
  }

  request() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); });
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    onLoad.delete(this.wake);
    this.backdrop = undefined;
  }

  // ------------------------------------------------------------------ coordinates
  get dpr() { return window.devicePixelRatio || 1; }

  toScreen(p: Vec2): Vec2 {
    const r = this.canvas.getBoundingClientRect();
    return { x: r.width / 2 + (p.x - this.centre.x) * this.zoom, y: r.height / 2 + (p.y - this.centre.y) * this.zoom };
  }

  toWorld(clientX: number, clientY: number): Vec2 {
    const r = this.canvas.getBoundingClientRect();
    return { x: (clientX - r.left - r.width / 2) / this.zoom + this.centre.x, y: (clientY - r.top - r.height / 2) / this.zoom + this.centre.y };
  }

  zoomAt(clientX: number, clientY: number, f: number) {
    const before = this.toWorld(clientX, clientY);
    this.zoom = Math.min(8, Math.max(0.3, this.zoom * f));
    const after = this.toWorld(clientX, clientY);
    this.centre = { x: this.centre.x + before.x - after.x, y: this.centre.y + before.y - after.y };
    this.request();
  }

  /** Item placement in the virtual room (engine grid coordinates). */
  placement(def: FurnitureDefinition, rot: Rotation) {
    const wall = def.placementType === 'wall';
    const r = (wall ? rot % 2 : rot) as Rotation;
    const s = rotatedSize(def.footprint.w, def.footprint.d, r);
    const mid = (n: number) => Math.max(1, Math.floor((ROOM_N - n) / 2));
    let x0 = mid(s.w), y0 = mid(s.d), z0 = 0;
    if (wall) {
      z0 = def.wallElevation ?? 1.25;
      if (r === 0) y0 = 0; else x0 = 0;
    } else if (isSpatial(def)) z0 = this.opts?.elevation ?? 0;
    return { x0, y0, z0, s, r, cx: x0 + s.w / 2, cy: y0 + s.d / 2 };
  }

  fit(margin = 160) {
    const o = this.opts;
    if (!o) return;
    const p = this.placement(o.def, o.rot);
    const a = gridToScreen(p.cx, p.cy, p.z0);
    const h = Math.max(o.def.height, 1) * ENGINE.zPx;
    this.centre = { x: a.x, y: a.y - h / 2 };
    const r = this.canvas.getBoundingClientRect();
    const span = (p.s.w + p.s.d) * 48 + margin;
    this.zoom = Math.min(4, Math.max(0.2, Math.min(r.width / span, r.height / (h + span / 2 + margin / 2))));
    this.request();
  }

  // ------------------------------------------------------------------ sprites
  private sprite(def: FurnitureDefinition, variant: string | undefined, rot: Rotation): Sprite | undefined {
    const proc = proceduralArt(def, variant);
    if (proc) {
      const art = renderModel(proc.model, proc.params, rot);
      const img = load(svgSrc(art.svg));
      return img && { img, w: art.width, h: art.height, ax: art.anchorX, ay: art.anchorY, flip: false };
    }
    const found = resolveImageView(def, variant, rot);
    if (!found) return undefined;
    const id = found.view.assetId!;
    const src = this.assetSrc.get(id);
    if (!src) {
      void assetUrl(id).then((u) => { if (u) { this.assetSrc.set(id, u); this.request(); } });
      return undefined;
    }
    const img = load(src);
    if (!img) return undefined;
    const { anchor, scale } = found.view;
    return { img, w: img.naturalWidth * scale, h: img.naturalHeight * scale, ax: (found.flipX ? img.naturalWidth - anchor.x : anchor.x) * scale, ay: anchor.y * scale, flip: found.flipX };
  }

  private drawSprite(sp: Sprite, at: Vec2, alpha = 1) {
    const c = this.ctx;
    c.save();
    c.globalAlpha = alpha;
    c.translate(at.x - sp.ax, at.y - sp.ay);
    if (sp.flip) { c.translate(sp.w, 0); c.scale(-1, 1); }
    c.drawImage(sp.img, 0, 0, sp.w, sp.h);
    c.restore();
  }

  // ------------------------------------------------------------------ drawing
  draw() {
    const o = this.opts;
    const cv = this.canvas;
    const r = cv.getBoundingClientRect();
    const W = Math.max(1, Math.round(r.width * this.dpr)), H = Math.max(1, Math.round(r.height * this.dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, W, H);
    if (!o) return;
    const k = this.zoom * this.dpr;
    c.setTransform(k, 0, 0, k, W / 2 - this.centre.x * k, H / 2 - this.centre.y * k);

    const def = o.def;
    const p = this.placement(def, o.rot);
    const wall = def.placementType === 'wall';
    const P = (x: number, y: number, z: number) => gridToScreen(x, y, z);

    // ---- room
    if (o.background === 'room' || wall || o.refs.includes('wall') || o.refs.includes('door')) this.drawRoom(o, o.background === 'room');
    if (o.grid) {
      c.beginPath();
      for (let i = 0; i <= ROOM_N; i++) {
        const a = P(i, 0, 0), b = P(i, ROOM_N, 0), e = P(0, i, 0), f = P(ROOM_N, i, 0);
        c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.moveTo(e.x, e.y); c.lineTo(f.x, f.y);
      }
      c.strokeStyle = 'rgba(122,85,110,0.22)';
      c.lineWidth = 1 / this.zoom;
      c.stroke();
    }
    // ---- building platform under raised spatial items
    if (!wall && p.z0 > 0) {
      this.poly([P(p.x0, p.y0, 0), P(p.x0 + p.s.w, p.y0, 0), P(p.x0 + p.s.w, p.y0 + p.s.d, 0), P(p.x0, p.y0 + p.s.d, 0)], 'rgba(110,120,180,0.14)');
      const g = P(p.cx, p.cy, 0), t = P(p.cx, p.cy, p.z0);
      c.setLineDash([4 / this.zoom, 4 / this.zoom]);
      c.beginPath(); c.moveTo(g.x, g.y); c.lineTo(t.x, t.y);
      c.strokeStyle = 'rgba(90,100,170,0.6)'; c.stroke();
      c.setLineDash([]);
      this.poly([P(p.x0, p.y0, p.z0), P(p.x0 + p.s.w, p.y0, p.z0), P(p.x0 + p.s.w, p.y0 + p.s.d, p.z0), P(p.x0, p.y0 + p.s.d, p.z0)], 'rgba(110,120,180,0.16)', 'rgba(90,100,170,0.6)');
    }
    // ---- footprint
    const z = p.z0;
    if (o.footprint) {
      this.poly([P(p.x0, p.y0, z), P(p.x0 + p.s.w, p.y0, z), P(p.x0 + p.s.w, p.y0 + p.s.d, z), P(p.x0, p.y0 + p.s.d, z)], 'rgba(242,120,143,0.22)', 'rgba(226,90,118,0.85)');
    }

    // ---- reference objects (behind the item first, then in front)
    const refs = this.refPlacements(o, p);
    const itemDepth = p.cx + p.cy;
    for (const rf of refs.filter((x) => x.depth < itemDepth)) this.drawSprite(rf.sp, rf.at);

    // ---- the item
    const anchor = P(p.cx, p.cy, p.z0);
    this.anchorWorld = anchor;
    const sp = this.sprite(def, o.variant, p.r);
    if (sp) {
      this.drawSprite(sp, anchor);
      this.itemRect = { x: anchor.x - sp.ax, y: anchor.y - sp.ay, w: sp.w, h: sp.h };
    } else this.itemRect = undefined;

    // ---- test objects on surfaces (lowest first so higher shelves overlap lower ones)
    this.testRects = [];
    const zOf = (id: string) => def.surfaces.find((s) => s.id === id)?.z ?? 0;
    const order = [...o.tests].sort((a, b) => zOf(a.surfaceId) - zOf(b.surfaceId));
    for (const t of order) {
      const sf = def.surfaces.find((s) => s.id === t.surfaceId);
      const td = this.catalog.get(t.defId);
      if (!sf || !td) continue;
      const rr = rotateLocalRect({ x0: t.x, y0: t.y, x1: t.x, y1: t.y }, def.footprint.w, def.footprint.d, p.r);
      const tsp = this.sprite(td, undefined, 0);
      if (!tsp) continue;
      const at = P(p.x0 + rr.x0, p.y0 + rr.y0, p.z0 + sf.z);
      this.drawSprite(tsp, at);
      this.testRects.push({ i: o.tests.indexOf(t), x: at.x - tsp.ax, y: at.y - tsp.ay, w: tsp.w, h: tsp.h });
    }
    for (const rf of refs.filter((x) => x.depth >= itemDepth)) this.drawSprite(rf.sp, rf.at);

    // ---- overlays
    if (o.collision) {
      localCollisionBoxes(def).forEach((b, i) => {
        const rr = rotateLocalRect(b, def.footprint.w, def.footprint.d, p.r);
        const on = i === o.activeVolume;
        const rgb = def.collisionType === 'none' ? '120,120,120' : on ? '235,140,40' : '233,88,107';
        this.box(p.x0 + rr.x0, p.y0 + rr.y0, p.z0 + b.z0, p.x0 + rr.x1, p.y0 + rr.y1, p.z0 + b.z1, rgb, on ? 2.2 : 1.4);
      });
    }
    if (o.heightBox) {
      c.setLineDash([5 / this.zoom, 4 / this.zoom]);
      const t = [P(p.x0, p.y0, z + def.height), P(p.x0 + p.s.w, p.y0, z + def.height), P(p.x0 + p.s.w, p.y0 + p.s.d, z + def.height), P(p.x0, p.y0 + p.s.d, z + def.height)];
      this.poly(t, undefined, 'rgba(160,80,120,0.7)');
      c.beginPath();
      for (const [x, y] of [[p.x0 + p.s.w, p.y0], [p.x0 + p.s.w, p.y0 + p.s.d], [p.x0, p.y0 + p.s.d]]) {
        const a = P(x, y, z), b = P(x, y, z + def.height);
        c.moveTo(a.x, a.y); c.lineTo(b.x, b.y);
      }
      c.stroke();
      c.setLineDash([]);
    }
    if (o.surfaces) {
      for (const sf of def.surfaces) {
        const rr = rotateLocalRect(sf.rect, def.footprint.w, def.footprint.d, p.r);
        const zz = p.z0 + sf.z;
        const on = sf.id === o.activeSurface;
        if (sf.enabled === false) c.setLineDash([4 / this.zoom, 3 / this.zoom]);
        this.poly([P(p.x0 + rr.x0, p.y0 + rr.y0, zz), P(p.x0 + rr.x1, p.y0 + rr.y0, zz), P(p.x0 + rr.x1, p.y0 + rr.y1, zz), P(p.x0 + rr.x0, p.y0 + rr.y1, zz)],
          sf.enabled === false ? undefined : on ? 'rgba(90,170,235,0.45)' : 'rgba(90,170,235,0.22)', on ? 'rgba(40,130,210,1)' : 'rgba(60,150,220,0.8)', on ? 2.2 : 1.4);
        c.setLineDash([]);
      }
    }
    if (o.anchor) {
      c.save();
      c.translate(anchor.x, anchor.y);
      c.scale(1 / this.zoom, 1 / this.zoom);
      c.strokeStyle = '#ffffff'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(-9, 0); c.lineTo(9, 0); c.moveTo(0, -9); c.lineTo(0, 9); c.stroke();
      c.strokeStyle = '#e5384f'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(-9, 0); c.lineTo(9, 0); c.moveTo(0, -9); c.lineTo(0, 9); c.stroke();
      c.beginPath(); c.arc(0, 0, 5, 0, Math.PI * 2); c.stroke();
      c.restore();
    }
    // scale handle (image furniture)
    if (sp && def.art.kind === 'image' && this.itemRect && o.handles !== false) {
      const h = this.handle();
      c.save();
      c.translate(h.x, h.y);
      c.scale(1 / this.zoom, 1 / this.zoom);
      c.fillStyle = '#ffffff'; c.strokeStyle = '#d9536d'; c.lineWidth = 2;
      c.beginPath(); c.arc(0, 0, 7, 0, Math.PI * 2); c.fill(); c.stroke();
      c.restore();
      c.strokeStyle = 'rgba(217,83,109,0.35)'; c.lineWidth = 1 / this.zoom;
      c.strokeRect(this.itemRect.x, this.itemRect.y, this.itemRect.w, this.itemRect.h);
    }
  }

  /** Scale handle position (bottom-right corner of the image). */
  handle(): Vec2 {
    const r = this.itemRect!;
    return { x: r.x + r.w, y: r.y + r.h };
  }

  /** Local (un-rotated footprint frame) point under a client point, on the plane at item height z. */
  localAt(clientX: number, clientY: number, z: number): Vec2 | undefined {
    const o = this.opts;
    if (!o) return undefined;
    const p = this.placement(o.def, o.rot);
    const w = this.toWorld(clientX, clientY);
    const g = screenToGrid(w.x, w.y, p.z0 + z);
    return unrotateLocalPoint(g.x - p.x0, g.y - p.y0, o.def.footprint.w, o.def.footprint.d, p.r);
  }

  /** Test object under a client point (index into opts.tests). */
  hitTest(clientX: number, clientY: number): number | undefined {
    const w = this.toWorld(clientX, clientY);
    for (let k = this.testRects.length - 1; k >= 0; k--) {
      const r = this.testRects[k];
      if (w.x >= r.x && w.x <= r.x + r.w && w.y >= r.y && w.y <= r.y + r.h) return r.i;
    }
    return undefined;
  }

  /** Surface under a client point (highest first). */
  hitSurface(clientX: number, clientY: number): string | undefined {
    const o = this.opts;
    if (!o?.surfaces) return undefined;
    const list = [...o.def.surfaces].sort((a, b) => b.z - a.z);
    for (const s of list) {
      const l = this.localAt(clientX, clientY, s.z);
      if (l && l.x >= s.rect.x0 && l.x <= s.rect.x1 && l.y >= s.rect.y0 && l.y <= s.rect.y1) return s.id;
    }
    return undefined;
  }

  /** What is under a client point: anchor handle, scale handle, the image or nothing. */
  hit(clientX: number, clientY: number): 'anchor' | 'scale' | 'image' | undefined {
    const w = this.toWorld(clientX, clientY);
    const tol = 12 / this.zoom;
    if (this.opts?.anchor && Math.hypot(w.x - this.anchorWorld.x, w.y - this.anchorWorld.y) < tol) return 'anchor';
    if (this.itemRect && this.opts?.def.art.kind === 'image' && this.opts.handles !== false) {
      const h = this.handle();
      if (Math.hypot(w.x - h.x, w.y - h.y) < tol) return 'scale';
      const r = this.itemRect;
      if (w.x >= r.x && w.x <= r.x + r.w && w.y >= r.y && w.y <= r.y + r.h) return 'image';
    }
    return undefined;
  }

  private refPlacements(o: PreviewOptions, p: ReturnType<LabPreview['placement']>) {
    const out: Array<{ sp: Sprite; at: Vec2; depth: number }> = [];
    let x = p.x0 + p.s.w + 0.4;
    const y = p.y0;
    for (const id of o.refs) {
      const ref = REFS.find((r) => r.id === id);
      const d = ref?.def ? this.catalog.get(ref.def) : undefined;
      if (!d) continue;
      const sp = this.sprite(d, undefined, 0);
      const cx = x + d.footprint.w / 2, cy = y + d.footprint.d / 2;
      if (sp) out.push({ sp, at: gridToScreen(cx, cy, 0), depth: cx + cy });
      x += d.footprint.w + 0.3;
    }
    return out;
  }

  private drawRoom(o: PreviewOptions, full: boolean) {
    const key = JSON.stringify([o.floor, o.wallpaper, full]);
    if (this.backdrop?.key !== key) {
      const room = createRoom('lab', ROOM_N, ROOM_N, {
        floorData: { tiles: Array(ROOM_N * ROOM_N).fill(o.floor) },
        wallData: { left: { wallpaper: o.wallpaper, visible: true }, right: { wallpaper: o.wallpaper, visible: true }, height: ENGINE.wallHeight },
      });
      const bd = renderBackdrop(room, 2);
      this.backdrop = { key, canvas: bd.canvas, x: bd.originX, y: bd.originY, res: bd.res };
    }
    const c = this.ctx;
    const b = this.backdrop;
    if (full) {
      c.drawImage(b.canvas, b.x, b.y, b.canvas.width / b.res, b.canvas.height / b.res);
    } else {
      // only the walls: clip away the floor diamond
      c.save();
      c.beginPath();
      const P = gridToScreen;
      const pts = [P(0, 0, ENGINE.wallHeight), P(ROOM_N, 0, ENGINE.wallHeight), P(ROOM_N, 0, 0), P(0, 0, 0), P(0, ROOM_N, 0), P(0, ROOM_N, ENGINE.wallHeight)];
      pts.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)));
      c.closePath();
      c.clip();
      c.drawImage(b.canvas, b.x, b.y, b.canvas.width / b.res, b.canvas.height / b.res);
      c.restore();
    }
    if (o.refs.includes('door')) {
      // a 1 x 2.1 door frame on the left wall, two tiles from the corner
      const P = gridToScreen;
      const f = [P(0, 4.6, 0), P(0, 4.6, 2.1), P(0, 5.6, 2.1), P(0, 5.6, 0)];
      this.poly(f, 'rgba(255,255,255,0.35)', 'rgba(140,95,70,0.9)', 3);
    }
  }

  private poly(pts: Vec2[], fill?: string, stroke?: string, width = 1.4) {
    const c = this.ctx;
    c.beginPath();
    pts.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)));
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = width / this.zoom; c.stroke(); }
  }

  /** Translucent 3D box (visible faces only). */
  private box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, rgb: string, width = 1.4) {
    const P = gridToScreen;
    // hidden back edges (dashed) so the box reads as a volume, then the three visible faces
    const c = this.ctx;
    c.setLineDash([3 / this.zoom, 3 / this.zoom]);
    c.beginPath();
    const b = P(x0, y0, z0);
    for (const q of [P(x1, y0, z0), P(x0, y1, z0), P(x0, y0, z1)]) { c.moveTo(b.x, b.y); c.lineTo(q.x, q.y); }
    c.strokeStyle = `rgba(${rgb},0.45)`; c.lineWidth = 1 / this.zoom; c.stroke();
    c.setLineDash([]);
    this.poly([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], `rgba(${rgb},0.16)`, `rgba(${rgb},0.75)`, width);
    this.poly([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], `rgba(${rgb},0.22)`, `rgba(${rgb},0.75)`, width);
    this.poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], `rgba(${rgb},0.1)`, `rgba(${rgb},0.75)`, width);
  }
}
