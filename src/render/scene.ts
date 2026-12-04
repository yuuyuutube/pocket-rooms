/**
 * Pixi room scene. Pure view: it receives fully resolved data and draws it.
 * Layers (back to front): backdrop, grid, floor highlights, rugs, floor shadows,
 * depth-sorted furniture, overlay highlights.
 */
import { Application, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { ENGINE, HALF_H, HALF_W } from '../engine/config';
import { depthSort, hiddenInside, type SortItem } from '../engine/depthSort';
import type { AABB } from '../engine/geometry';
import { isFlatWallItem } from '../engine/geometry';
import { boxScreenRect, clamp, gridToScreen, type Vec2 } from '../engine/iso';
import type { ResolvedInstance, ResolvedMap } from '../engine/resolve';
import type { RoomData } from '../model/types';
import { backdropBounds, renderBackdrop } from './backdrop';
import { TextureStore, type SpriteArt } from './textures';
import { exteriorBounds, exteriorSky, renderExterior } from '../art/exterior';
import { exteriorById } from '../content/exteriors';
import { motionFrame } from '../art/motion';
import { materialsVersion } from '../art/materials';

export interface Highlight {
  kind: 'box' | 'cells' | 'wall';
  box?: AABB;
  cells?: Array<[number, number]>;
  wall?: 'left' | 'right';
  valid: boolean;
  /** Spatial items also get a ground projection and vertical guide lines. */
  spatial?: boolean;
}

export interface SceneInput {
  room: RoomData;
  resolved: ResolvedMap;
  showGrid: boolean;
  selection: string | null;
  ghostIds: Set<string>;
  ghostValid: boolean;
  highlights: Highlight[];
  /** Height filter (STAGE 4.4c): not drawn at all (no shadow, no outline). */
  hidden?: Set<string>;
  /** Height filter, single-layer editing: drawn faint (locked). */
  dimmed?: Set<string>;
  /** Height of the fixed build plane to show as a grid (null / undefined: none). */
  buildPlane?: number | null;
  /** STAGE 4.4 multi-selection: every member gets the selection outline. */
  group?: Set<string>;
  /** Selection box being drawn (world coordinates). */
  marquee?: { x0: number; y0: number; x1: number; y1: number };
}

interface ItemView {
  key: string;
  root: Container;
  sprite: Sprite;
  shadow?: Sprite;
  art?: SpriteArt;
  res: ResolvedInstance;
}

const SHADOW_RES = 2;
const ACCENT = 0xf2788f;
const OK = 0x58c49a;
const BAD = 0xf05d6c;

export class RoomScene {
  app = new Application();
  textures = new TextureStore();
  world = new Container();
  private exterior = new Sprite(Texture.EMPTY);
  private skyMotion = new Graphics();
  private skyTick = -1;
  private exteriorKey = '';
  private backdrop = new Sprite(Texture.EMPTY);
  private grid = new Graphics();
  private floorFx = new Graphics();
  private rugLayer = new Container();
  private shadowLayer = new Container();
  private itemLayer = new Container();
  private overlayFx = new Graphics();
  private views = new Map<string, ItemView>();
  private shadowTex = new Map<string, Texture>();
  private backdropKey = '';
  private drawOrder: string[] = [];
  private rugOrder: string[] = [];
  private last?: SceneInput;
  /** The room as last drawn (photo mode: with its photo-only wall settings). */
  get shownRoom() { return this.last?.room; }
  private onNeedRender: () => void = () => {};
  /** Texture keys with a pending load callback (one callback per key, never per update). */
  private waiting = new Set<string>();
  private renderQueued = false;
  private motionTime = 0;
  private motionLocks = 0;
  private reducedMotion = false;

  /**
   * Frees furniture textures the shown room does not use (STAGE 4.7, after a room switch).
   * Textures used in the last `idleMs` stay, so switching back and forth stays instant.
   */
  releaseUnused(idleMs = 20000) {
    const keep = new Set<string>();
    for (const v of this.views.values()) if (v.key) keep.add(v.key);
    this.textures.prune(idleMs, keep);
  }

  /** Coalesces async re-render requests (texture arrivals) into one per frame. */
  private requestRender() {
    if (this.renderQueued) return;
    this.renderQueued = true;
    requestAnimationFrame(() => {
      this.renderQueued = false;
      this.onNeedRender();
    });
  }
  ready = false;
  resolution: number = ENGINE.spriteResolution;

  async init(host: HTMLElement, onNeedRender: () => void) {
    this.onNeedRender = onNeedRender;
    await this.app.init({
      resizeTo: host,
      backgroundAlpha: 0,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      preference: 'webgl',
    });
    host.appendChild(this.app.canvas);
    this.app.canvas.style.touchAction = 'none';
    this.world.addChild(this.exterior, this.skyMotion, this.backdrop, this.grid, this.floorFx, this.rugLayer, this.shadowLayer, this.itemLayer, this.overlayFx);
    this.app.stage.addChild(this.world);
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion = preference.matches;
    preference.addEventListener('change', (e) => { this.reducedMotion = e.matches; });
    this.app.ticker.add((ticker) => this.tickMotion(ticker.deltaMS));
    this.ready = true;
  }

  get canvas() { return this.app.canvas; }

  get exteriorVisible() { return this.exterior.visible; }
  setExteriorVisible(visible: boolean) {
    this.exterior.visible = visible && this.exterior.texture !== Texture.EMPTY;
    this.skyMotion.visible = this.exterior.visible;
  }

  /** Draw order of non-rug items (used for surface hit tests). */
  get order() { return this.drawOrder; }

  /** A photo uses one consistent animation instant, including its high-res textures. */
  freezeMotion() {
    this.motionLocks++;
    let released = false;
    return () => { if (!released) { this.motionLocks--; released = true; } };
  }

  private frame(r: ResolvedInstance) { return motionFrame(r.def.animation, this.motionTime, this.reducedMotion); }

  private applyArt(v: ItemView, art: SpriteArt, key: string) {
    v.art = art; v.key = key;
    v.sprite.texture = art.texture;
    v.sprite.scale.set(art.width / art.texture.width, art.height / art.texture.height);
    v.sprite.position.set(-art.anchorX, -art.anchorY);
  }

  private tickMotion(deltaMs: number) {
    if (!this.ready || document.hidden || this.motionLocks) return;
    if (!this.reducedMotion) this.motionTime += Math.min(100, deltaMs);
    const skyTick = this.reducedMotion ? 0 : Math.floor(this.motionTime / 80);
    if (skyTick !== this.skyTick) { this.skyTick = skyTick; this.paintSky(); }
    for (const v of this.views.values()) {
      const r = v.res;
      if (!r.def.animation) continue;
      const frame = this.frame(r), key = this.textures.key(r.def, r.inst.variant, r.absRot, this.resolution, frame);
      if (key === v.key) continue;
      const art = this.textures.get(r.def, r.inst.variant, r.absRot, this.resolution, frame);
      if (art) this.applyArt(v, art, key);
      else void this.textures.load(r.def, r.inst.variant, r.absRot, this.resolution, frame);
    }
  }

  private paintSky() {
    this.skyMotion.clear();
    if (!this.last) return;
    for (const s of exteriorSky(this.last.room, this.reducedMotion ? 0 : this.motionTime)) {
      const shape = s.points ? this.skyMotion.poly(s.points, true) : this.skyMotion.ellipse(s.x, s.y, s.rx, s.ry);
      shape.fill({ color: s.color, alpha: s.alpha });
    }
  }

  update(input: SceneInput) {
    if (!this.ready) return;
    this.last = input;
    const { room } = input;
    const ekey = JSON.stringify([room.environmentSettings.exterior, room.size, room.wallData.height, this.resolution]);
    if (ekey !== this.exteriorKey) {
      this.exteriorKey = ekey;
      const art = renderExterior(room, this.resolution, false);
      const old = this.exterior.texture;
      this.exterior.texture = art ? Texture.from(art.canvas) : Texture.EMPTY;
      this.exterior.visible = !!art;
      this.skyMotion.visible = !!art;
      this.paintSky();
      if (art) { this.exterior.position.set(art.originX, art.originY); this.exterior.scale.set(1 / art.res); }
      if (old !== Texture.EMPTY) old.destroy(true);
    }
    const bkey = JSON.stringify([room.size, room.floorData.tiles, room.wallData, materialsVersion()]) + this.resolution;
    if (bkey !== this.backdropKey) {
      this.backdropKey = bkey;
      const bb = backdropBounds(room);
      const bres = Math.max(1, Math.min(this.resolution, 8192 / (bb.right - bb.left), 8192 / (bb.bottom - bb.top)));
      const bd = renderBackdrop(room, bres);
      const old = this.backdrop.texture;
      this.backdrop.texture = Texture.from(bd.canvas);
      if (old !== Texture.EMPTY) old.destroy(true);
      this.backdrop.position.set(bd.originX, bd.originY);
      this.backdrop.scale.set(1 / bd.res);
    }
    this.drawGrid(room, input.showGrid);
    this.syncItems(input);
    this.drawHighlights(input);
  }

  private drawGrid(room: RoomData, show: boolean) {
    const g = this.grid;
    g.clear();
    if (!show) return;
    const { w, d } = room.size;
    for (let x = 0; x <= w; x++) {
      const a = gridToScreen(x, 0);
      const b = gridToScreen(x, d);
      g.moveTo(a.x, a.y).lineTo(b.x, b.y);
    }
    for (let y = 0; y <= d; y++) {
      const a = gridToScreen(0, y);
      const b = gridToScreen(w, y);
      g.moveTo(a.x, a.y).lineTo(b.x, b.y);
    }
    g.stroke({ width: 1, color: 0x7a5538, alpha: 0.2 });
  }

  private sortBox(r: ResolvedInstance): AABB {
    if (r.def.placementType === 'wall' && isFlatWallItem(r.def)) {
      return r.wall === 'right' ? { ...r.box, y0: 0, y1: 0 } : { ...r.box, x0: 0, x1: 0 };
    }
    return r.box;
  }

  private syncItems(input: SceneInput) {
    const { resolved } = input;
    const alive = new Set<string>();
    const items: SortItem[] = [];
    const rugs: ResolvedInstance[] = [];
    const onHiddenWall = (r: ResolvedInstance | undefined): boolean => {
      for (let i = 0; r && i < 32; i++) {
        if (r.wall) return !(r.wall === 'left' ? input.room.wallData.left.visible : input.room.wallData.right.visible);
        r = r.parentId ? resolved.get(r.parentId) : undefined;
      }
      return false;
    };
    for (const r of resolved.values()) {
      if (input.hidden?.has(r.inst.instanceId)) continue;
      if (onHiddenWall(r)) continue;
      alive.add(r.inst.instanceId);
      if (r.def.placementType === 'rug' && !r.parentId) { rugs.push(r); continue; }
      const anc: string[] = [];
      const behind: string[] = [];
      let cur = r;
      let p = r.parentId;
      while (p && anc.length < 16) {
        anc.push(p);
        const parent = resolved.get(p);
        if (!parent) break;
        // something inside a shelf that faces away is hidden by it (and so is what it carries)
        if (hiddenInside(parent.def, parent.absRot, cur.inst.surfaceId)) behind.push(p);
        cur = parent;
        p = parent.parentId;
      }
      items.push({ id: r.inst.instanceId, box: this.sortBox(r), ancestors: anc, ...(behind.length ? { behind } : {}) });
    }
    this.drawOrder = depthSort(items);
    rugs.sort((a, b) => a.box.x0 + a.box.y0 - (b.box.x0 + b.box.y0));
    this.rugOrder = rugs.map((r) => r.inst.instanceId);

    for (const [id, v] of this.views) {
      if (!alive.has(id)) {
        v.root.destroy({ children: true });
        v.shadow?.destroy();
        this.views.delete(id);
      }
    }

    const place = (id: string, parent: Container, z: number) => {
      const r = resolved.get(id)!;
      const rot = r.absRot;
      const variant = r.inst.variant;
      const frame = this.frame(r);
      const key = this.textures.key(r.def, variant, rot, this.resolution, frame);
      let v = this.views.get(id);
      if (!v) {
        const root = new Container();
        const sprite = new Sprite(Texture.EMPTY);
        root.addChild(sprite);
        v = { key: '', root, sprite, res: r };
        this.views.set(id, v);
      }
      v.res = r;
      if (v.key !== key || !v.art) {
        const art = this.textures.get(r.def, variant, rot, this.resolution, frame);
        if (art) {
          this.applyArt(v, art, key);
        } else {
          // keep showing the previous art (if any) until the new texture is ready: no flicker
          if (!v.art) v.sprite.texture = Texture.EMPTY;
          const lk = this.textures.key(r.def, variant, rot, this.resolution, frame);
          if (!this.waiting.has(lk)) {
            this.waiting.add(lk);
            void this.textures.load(r.def, variant, rot, this.resolution, frame).then((a) => {
              this.waiting.delete(lk);
              if (a) this.requestRender();
            });
          }
        }
      }
      // anchor = footprint centre at the base height (wall items: centre of their footprint)
      const s = gridToScreen((r.box.x0 + r.box.x1) / 2, (r.box.y0 + r.box.y1) / 2, r.box.z0);
      v.root.position.set(s.x, s.y);
      const ghost = input.ghostIds.has(id);
      v.root.visible = !input.hidden?.has(id);
      v.root.alpha = ghost ? 0.72 : input.dimmed?.has(id) ? 0.22 : 1;
      v.sprite.tint = ghost && !input.ghostValid ? 0xff9a9a : 0xffffff;
      if (v.root.parent !== parent) parent.addChild(v.root);
      v.root.zIndex = z;
      this.syncShadow(v, r, ghost);
      if (v.shadow) {
        v.shadow.visible = v.root.visible;
        if (v.shadow.parent !== v.root && input.dimmed?.has(id)) v.shadow.alpha = 0.22;
      }
    };

    this.rugOrder.forEach((id, i) => place(id, this.rugLayer, i));
    this.drawOrder.forEach((id, i) => place(id, this.itemLayer, i));
    this.rugLayer.sortChildren();
    this.itemLayer.sortChildren();
  }

  private syncShadow(v: ItemView, r: ResolvedInstance, ghost: boolean) {
    // floating spatial items cast no contact shadow (a blob far below would read as a different object)
    const floating = !!r.spatial && r.box.z0 > 0.01;
    const wants = r.def.placementType === 'floor' && r.def.collisionType !== 'none' && r.def.shadow !== false && !r.missing && !floating;
    if (!wants) {
      if (v.shadow) { v.shadow.destroy(); v.shadow = undefined; }
      return;
    }
    const fw = r.box.x1 - r.box.x0;
    const fd = r.box.y1 - r.box.y0;
    const tex = this.shadowTexture(fw, fd);
    if (!v.shadow) {
      v.shadow = new Sprite(tex);
      v.shadow.anchor.set(0.5);
      v.shadow.scale.set(1 / SHADOW_RES);
    }
    v.shadow.texture = tex;
    const c = gridToScreen((r.box.x0 + r.box.x1) / 2, (r.box.y0 + r.box.y1) / 2, r.box.z0);
    v.shadow.alpha = ghost ? 0.5 : 1;
    if (r.parentId) {
      // stacked items carry their shadow with them, under their own sprite
      if (v.shadow.parent !== v.root) v.root.addChildAt(v.shadow, 0);
      v.shadow.position.set(0, 0);
    } else {
      if (v.shadow.parent !== this.shadowLayer) this.shadowLayer.addChild(v.shadow);
      v.shadow.position.set(c.x, c.y);
    }
  }

  private shadowTexture(fw: number, fd: number): Texture {
    const key = `${fw.toFixed(3)}x${fd.toFixed(3)}`;
    let t = this.shadowTex.get(key);
    if (t) return t;
    const small = fw < 1 && fd < 1;
    const k = small ? 0.62 : 0.86;
    const res = SHADOW_RES;
    const blur = small ? 3 : 6;
    const wpx = (fw + fd) * HALF_W * k;
    const hpx = (fw + fd) * HALF_H * k;
    const pad = blur * 3;
    const c = document.createElement('canvas');
    c.width = Math.ceil((wpx + pad * 2) * res);
    c.height = Math.ceil((hpx + pad * 2) * res);
    const ctx = c.getContext('2d')!;
    ctx.scale(res, res);
    ctx.translate(pad + wpx / 2, pad + hpx / 2);
    const P = (x: number, y: number) => ({ x: (x - y) * HALF_W * k, y: (x + y) * HALF_H * k });
    const pts = [P(-fw / 2, -fd / 2), P(fw / 2, -fd / 2), P(fw / 2, fd / 2), P(-fw / 2, fd / 2)];
    ctx.filter = `blur(${blur}px)`;
    ctx.fillStyle = 'rgba(70,40,60,0.26)';
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
    t = Texture.from(c);
    this.shadowTex.set(key, t);
    return t;
  }

  private drawHighlights(input: SceneInput) {
    const f = this.floorFx;
    const o = this.overlayFx;
    f.clear();
    o.clear();

    const diamond = (g: Graphics, b: AABB, z: number) => {
      const pts = [gridToScreen(b.x0, b.y0, z), gridToScreen(b.x1, b.y0, z), gridToScreen(b.x1, b.y1, z), gridToScreen(b.x0, b.y1, z)];
      g.poly(pts.flatMap((p) => [p.x, p.y]));
    };
    for (const h of input.highlights) {
      const color = h.valid ? OK : BAD;
      if (h.kind === 'cells' && h.cells) {
        for (const [x, y] of h.cells) {
          diamond(f, { x0: x, y0: y, z0: 0, x1: x + 1, y1: y + 1, z1: 0 }, 0);
          f.fill({ color: 0xffffff, alpha: 0.28 }).stroke({ width: 1.5, color: ACCENT, alpha: 0.8 });
        }
      } else if (h.kind === 'box' && h.box) {
        if (h.spatial) this.drawGuides(h.box, color);
        const g = h.box.z0 > 0.01 ? o : f;
        diamond(g, h.box, h.box.z0);
        g.fill({ color, alpha: 0.28 }).stroke({ width: 2, color, alpha: 0.9 });
      } else if (h.kind === 'wall' && h.wall && h.box) {
        const b = h.box;
        const pts = h.wall === 'right'
          ? [gridToScreen(b.x0, 0, b.z0), gridToScreen(b.x1, 0, b.z0), gridToScreen(b.x1, 0, b.z1), gridToScreen(b.x0, 0, b.z1)]
          : [gridToScreen(0, b.y0, b.z0), gridToScreen(0, b.y1, b.z0), gridToScreen(0, b.y1, b.z1), gridToScreen(0, b.y0, b.z1)];
        o.poly(pts.flatMap((p) => [p.x, p.y])).fill({ color, alpha: 0.18 }).stroke({ width: 2, color, alpha: 0.85 });
      }
    }
    const outline = (sel: ResolvedInstance, fill: number) => {
      const b = sel.box;
      if (sel.wall) {
        const pts = sel.wall === 'right'
          ? [gridToScreen(b.x0, 0, b.z0), gridToScreen(b.x1, 0, b.z0), gridToScreen(b.x1, 0, b.z1), gridToScreen(b.x0, 0, b.z1)]
          : [gridToScreen(0, b.y0, b.z0), gridToScreen(0, b.y1, b.z0), gridToScreen(0, b.y1, b.z1), gridToScreen(0, b.y0, b.z1)];
        o.poly(pts.flatMap((p) => [p.x, p.y])).stroke({ width: 2.5, color: ACCENT, alpha: 0.95 });
      } else {
        if (sel.spatial) this.drawGuides(b, ACCENT);
        const g = sel.box.z0 > 0.01 ? o : f;
        diamond(g, b, b.z0);
        g.fill({ color: ACCENT, alpha: fill }).stroke({ width: 2.5, color: ACCENT, alpha: 0.95 });
      }
    };
    const sel = input.selection ? input.resolved.get(input.selection) : undefined;
    if (sel && !input.ghostIds.has(sel.inst.instanceId) && !input.hidden?.has(sel.inst.instanceId)) outline(sel, 0.16);
    if (input.group?.size) {
      for (const id of input.group) {
        const r = input.resolved.get(id);
        if (r && !input.ghostIds.has(id) && !input.hidden?.has(id)) outline(r, 0.1);
      }
    }
    if (input.marquee) {
      const m = input.marquee;
      const x = Math.min(m.x0, m.x1), y = Math.min(m.y0, m.y1);
      const w = Math.abs(m.x1 - m.x0), h = Math.abs(m.y1 - m.y0);
      o.rect(x, y, w, h).fill({ color: ACCENT, alpha: 0.08 }).stroke({ width: 1.5 / this.zoom, color: ACCENT, alpha: 0.9 });
    }
    if (input.buildPlane != null && input.buildPlane > 0.001) this.drawBuildPlane(input.room, input.buildPlane);
  }

  /** Ground projection of a raised box plus vertical guide lines from its three front corners. */
  private drawGuides(b: AABB, color: number) {
    if (b.z0 <= 0.01) return;
    const f = this.floorFx;
    const o = this.overlayFx;
    const ground = [gridToScreen(b.x0, b.y0, 0), gridToScreen(b.x1, b.y0, 0), gridToScreen(b.x1, b.y1, 0), gridToScreen(b.x0, b.y1, 0)];
    f.poly(ground.flatMap((p) => [p.x, p.y])).fill({ color, alpha: 0.14 }).stroke({ width: 1.5, color, alpha: 0.6 });
    for (const [x, y] of [[b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]] as const) {
      const top = gridToScreen(x, y, b.z0);
      const bottom = gridToScreen(x, y, 0);
      // dotted line, drawn as short dashes so it reads as a guide rather than an object edge
      const len = bottom.y - top.y;
      for (let t = 0; t < len; t += 9) o.moveTo(top.x, top.y + t).lineTo(top.x, top.y + Math.min(len, t + 5));
    }
    o.stroke({ width: 1.5, color, alpha: 0.75 });
  }

  /** Fixed build height: a light grid over the room at that height. */
  private drawBuildPlane(room: RoomData, z: number) {
    const o = this.overlayFx;
    const { w, d } = room.size;
    const corners = [gridToScreen(0, 0, z), gridToScreen(w, 0, z), gridToScreen(w, d, z), gridToScreen(0, d, z)];
    o.poly(corners.flatMap((p) => [p.x, p.y])).fill({ color: 0x6db9de, alpha: 0.07 });
    for (let x = 0; x <= w; x++) {
      const a = gridToScreen(x, 0, z);
      const b = gridToScreen(x, d, z);
      o.moveTo(a.x, a.y).lineTo(b.x, b.y);
    }
    for (let y = 0; y <= d; y++) {
      const a = gridToScreen(0, y, z);
      const b = gridToScreen(w, y, z);
      o.moveTo(a.x, a.y).lineTo(b.x, b.y);
    }
    o.stroke({ width: 1, color: 0x3f8fbf, alpha: 0.28 });
  }

  // ------------------------------------------------------------ picking
  /** Topmost instance under a world point (pixel accurate). */
  pick(p: Vec2, filter?: (id: string) => boolean): string | undefined {
    const tryList = (ids: string[]) => {
      for (let i = ids.length - 1; i >= 0; i--) {
        const id = ids[i];
        if (filter && !filter(id)) continue;
        const v = this.views.get(id);
        if (!v?.art || !v.root.visible) continue;
        const lx = p.x - v.root.position.x + v.art.anchorX;
        const ly = p.y - v.root.position.y + v.art.anchorY;
        if (lx < 0 || ly < 0 || lx >= v.art.width || ly >= v.art.height) continue;
        const mx = Math.floor(lx * v.art.maskScale);
        const my = Math.floor(ly * v.art.maskScale);
        if (v.art.mask[my * v.art.maskW + mx] > 40) return id;
      }
      return undefined;
    };
    return tryList(this.drawOrder) ?? tryList(this.rugOrder);
  }

  /** Every instance under a world point, front-most first (pixel accurate). */
  pickAll(p: Vec2): string[] {
    const out: string[] = [];
    let guard = 0;
    for (let id = this.pick(p); id && guard < 64; id = this.pick(p, (x) => !out.includes(x)), guard++) out.push(id);
    return out;
  }

  /** Screen (client) rect of an instance, for floating UI. */
  instanceClientRect(id: string): DOMRect | undefined {
    const v = this.views.get(id);
    if (!v?.art) return undefined;
    const tl = this.worldToClient({ x: v.root.position.x - v.art.anchorX, y: v.root.position.y - v.art.anchorY });
    const br = this.worldToClient({ x: v.root.position.x - v.art.anchorX + v.art.width, y: v.root.position.y - v.art.anchorY + v.art.height });
    return new DOMRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
  }

  // ------------------------------------------------------------ camera
  get zoom() { return this.world.scale.x; }

  clientToWorld(cx: number, cy: number): Vec2 {
    const r = this.app.canvas.getBoundingClientRect();
    return { x: (cx - r.left - this.world.x) / this.zoom, y: (cy - r.top - this.world.y) / this.zoom };
  }

  worldToClient(p: Vec2): Vec2 {
    const r = this.app.canvas.getBoundingClientRect();
    return { x: p.x * this.zoom + this.world.x + r.left, y: p.y * this.zoom + this.world.y + r.top };
  }

  zoomAt(cx: number, cy: number, factor: number) {
    const r = this.app.canvas.getBoundingClientRect();
    const before = this.clientToWorld(cx, cy);
    const z = clamp(this.zoom * factor, ENGINE.minZoom, ENGINE.maxZoom);
    this.world.scale.set(z);
    this.world.x = cx - r.left - before.x * z;
    this.world.y = cy - r.top - before.y * z;
  }

  /** Camera as the world point at the viewport centre + zoom (viewport size independent). */
  getCamera(): { x: number; y: number; zoom: number } {
    const z = this.zoom;
    return { x: (this.app.screen.width / 2 - this.world.x) / z, y: (this.app.screen.height / 2 - this.world.y) / z, zoom: z };
  }

  setCamera(c: { x: number; y: number; zoom: number }) {
    const z = clamp(c.zoom, ENGINE.minZoom, ENGINE.maxZoom);
    this.world.scale.set(z);
    this.world.x = this.app.screen.width / 2 - c.x * z;
    this.world.y = this.app.screen.height / 2 - c.y * z;
  }

  /** Camera so that the world box `b` covers the client box `c` (PHOTO STUDIO auto framing). */
  showBox(b: { x: number; y: number; w: number; h: number }, c: { x: number; y: number; w: number; h: number }) {
    const r = this.app.canvas.getBoundingClientRect();
    // may go below the editor's minimum zoom: a whole room must fit a small frame on phones
    const z = clamp(c.w / Math.max(1e-6, b.w), 0.05, ENGINE.maxZoom);
    this.world.scale.set(z);
    this.world.x = c.x + c.w / 2 - r.left - (b.x + b.w / 2) * z;
    this.world.y = c.y + c.h / 2 - r.top - (b.y + b.h / 2) * z;
  }

  panBy(dx: number, dy: number) {
    this.world.x += dx;
    this.world.y += dy;
  }

  /** Zoom that fit() would use (the camera stores its zoom relative to this). */
  fitZoom(room: RoomData, insets = { top: 64, bottom: 24, left: 16, right: 16 }): number {
    const b = exteriorById(room.environmentSettings.exterior) ? exteriorBounds(room) : backdropBounds(room);
    const vw = this.app.screen.width - insets.left - insets.right;
    const vh = this.app.screen.height - insets.top - insets.bottom;
    return clamp(Math.min(vw / (b.right - b.left), vh / (b.bottom - b.top)), ENGINE.minZoom, 1.6);
  }

  /** Fit the whole room inside the viewport, leaving room for UI chrome. */
  fit(room: RoomData, insets = { top: 64, bottom: 24, left: 16, right: 16 }) {
    const b = exteriorById(room.environmentSettings.exterior) ? exteriorBounds(room) : backdropBounds(room);
    // tall builds (spatial stacks above the walls) stay in view
    if (this.last?.room.id === room.id) {
      for (const r of this.last.resolved.values()) {
        const q = boxScreenRect(r.box.x0, r.box.y0, r.box.z0, r.box.x1, r.box.y1, r.box.z1);
        b.left = Math.min(b.left, q.left);
        b.right = Math.max(b.right, q.right);
        b.top = Math.min(b.top, q.top - 8);
        b.bottom = Math.max(b.bottom, q.bottom);
      }
    }
    const vw = this.app.screen.width - insets.left - insets.right;
    const vh = this.app.screen.height - insets.top - insets.bottom;
    const z = clamp(Math.min(vw / (b.right - b.left), vh / (b.bottom - b.top)), ENGINE.minZoom, 1.6);
    this.world.scale.set(z);
    this.world.x = insets.left + vw / 2 - ((b.left + b.right) / 2) * z;
    this.world.y = insets.top + vh / 2 - ((b.top + b.bottom) / 2) * z;
  }

  rerender() {
    if (this.last) this.update(this.last);
  }

  /** Room bounds in world px including furniture overflow. */
  contentBounds(includeExterior = true): { left: number; top: number; right: number; bottom: number } | undefined {
    if (!this.last) return undefined;
    const b = includeExterior && exteriorById(this.last.room.environmentSettings.exterior) ? exteriorBounds(this.last.room) : backdropBounds(this.last.room);
    for (const v of this.views.values()) {
      if (!v.art) continue;
      const x0 = v.root.position.x - v.art.anchorX;
      const y0 = v.root.position.y - v.art.anchorY;
      b.left = Math.min(b.left, x0);
      b.top = Math.min(b.top, y0);
      b.right = Math.max(b.right, x0 + v.art.width);
      b.bottom = Math.max(b.bottom, y0 + v.art.height);
    }
    return b;
  }

  /** Bounds of the furniture art only (world px), undefined for an empty room. */
  furnitureBounds(): { left: number; top: number; right: number; bottom: number } | undefined {
    let b: { left: number; top: number; right: number; bottom: number } | undefined;
    for (const v of this.views.values()) {
      if (!v.art || !v.root.visible) continue;
      const x0 = v.root.position.x - v.art.anchorX;
      const y0 = v.root.position.y - v.art.anchorY;
      if (!b) b = { left: x0, top: y0, right: x0 + v.art.width, bottom: y0 + v.art.height };
      else {
        b.left = Math.min(b.left, x0);
        b.top = Math.min(b.top, y0);
        b.right = Math.max(b.right, x0 + v.art.width);
        b.bottom = Math.max(b.bottom, y0 + v.art.height);
      }
    }
    return b;
  }

  /** Hide editing aids (grid, highlights) for photos. */
  get editAidsVisible() { return this.grid.visible; }

  setEditAidsVisible(on: boolean) {
    this.grid.visible = on;
    this.floorFx.visible = on;
    this.overlayFx.visible = on;
  }

  /** Waits until every texture of the current room is loaded. */
  async whenLoaded(res: number = this.resolution) {
    if (!this.last) return;
    await Promise.all([...this.last.resolved.values()].map((r) => this.textures.load(r.def, r.inst.variant, r.absRot, res, this.frame(r))));
  }
}

