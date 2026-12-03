/**
 * Draws an arrangement of placed furniture (a blueprint) onto a plain 2D canvas, without the
 * room, walls or the Pixi scene: same art, same anchors, same depth order as the room.
 * Used for blueprint covers and library thumbnails.
 */
import { renderModel } from '../art/models';
import { proceduralArt, resolveImageView } from '../art/furnitureArt';
import { assetUrl } from '../data/assets';
import { depthSort, hiddenInside, type SortItem } from '../engine/depthSort';
import { gridToScreen } from '../engine/iso';
import { isFlatWallItem, type AABB } from '../engine/geometry';
import type { ResolvedInstance, ResolvedMap } from '../engine/resolve';
import type { FurnitureDefinition, Rotation } from '../model/types';

interface Art { img: HTMLImageElement; w: number; h: number; ax: number; ay: number; flipX: boolean }

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image load failed'));
    img.src = src;
  });
}

const artCache = new Map<string, Promise<Art | undefined>>();

function loadArt(def: FurnitureDefinition, variant: string | undefined, rot: Rotation): Promise<Art | undefined> {
  const k = `${def.id}@${def.updatedAt}|${variant ?? ''}|${rot}`;
  let p = artCache.get(k);
  if (!p) {
    p = (async () => {
      const proc = proceduralArt(def, variant);
      if (proc) {
        const art = renderModel(proc.model, proc.params, rot);
        const img = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(art.svg));
        return { img, w: art.width, h: art.height, ax: art.anchorX, ay: art.anchorY, flipX: false };
      }
      const found = resolveImageView(def, variant, rot);
      if (!found?.view.assetId) return undefined;
      const url = await assetUrl(found.view.assetId);
      if (!url) return undefined;
      const img = await loadImage(url);
      const s = found.view.scale;
      const ax = found.flipX ? (img.naturalWidth - found.view.anchor.x) * s : found.view.anchor.x * s;
      return { img, w: img.naturalWidth * s, h: img.naturalHeight * s, ax, ay: found.view.anchor.y * s, flipX: found.flipX };
    })().catch(() => undefined);
    artCache.set(k, p);
    if (artCache.size > 400) artCache.delete(artCache.keys().next().value!);
  }
  return p;
}

function sortBox(r: ResolvedInstance): AABB {
  if (r.def.placementType === 'wall' && isFlatWallItem(r.def)) return r.wall === 'right' ? { ...r.box, y0: 0, y1: 0 } : { ...r.box, x0: 0, x1: 0 };
  return r.box;
}

/** Back-to-front order (rugs first), like the room scene. */
export function drawOrder(resolved: ResolvedMap): string[] {
  const rugs: ResolvedInstance[] = [];
  const items: SortItem[] = [];
  for (const r of resolved.values()) {
    if (r.def.placementType === 'rug' && !r.parentId) { rugs.push(r); continue; }
    const anc: string[] = [];
    const behind: string[] = [];
    let cur = r;
    let p = r.parentId;
    while (p && anc.length < 16) {
      anc.push(p);
      const parent = resolved.get(p);
      if (!parent) break;
      if (hiddenInside(parent.def, parent.absRot, cur.inst.surfaceId)) behind.push(p);
      cur = parent;
      p = parent.parentId;
    }
    items.push({ id: r.inst.instanceId, box: sortBox(r), ancestors: anc, ...(behind.length ? { behind } : {}) });
  }
  rugs.sort((a, b) => a.box.x0 + a.box.y0 - (b.box.x0 + b.box.y0));
  return [...rugs.map((r) => r.inst.instanceId), ...depthSort(items)];
}

export interface ArrangementOpts {
  /** Longest edge of the output in px. */
  maxEdge?: number;
  /** Padding in output px. */
  pad?: number;
  background?: string;
  /** Marks a point (blueprint frame / world) with a pin: the placement anchor. */
  marker?: { x: number; y: number; z: number };
}

export async function renderArrangement(resolved: ResolvedMap, opts: ArrangementOpts = {}): Promise<HTMLCanvasElement | undefined> {
  const order = drawOrder(resolved);
  const placed: Array<{ art: Art; x: number; y: number }> = [];
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const id of order) {
    const res = resolved.get(id)!;
    const art = await loadArt(res.def, res.inst.variant, res.absRot);
    if (!art) continue;
    const s = gridToScreen((res.box.x0 + res.box.x1) / 2, (res.box.y0 + res.box.y1) / 2, res.box.z0);
    const x = s.x - art.ax, y = s.y - art.ay;
    placed.push({ art, x, y });
    l = Math.min(l, x); t = Math.min(t, y); r = Math.max(r, x + art.w); b = Math.max(b, y + art.h);
  }
  if (opts.marker) {
    const m = gridToScreen(opts.marker.x, opts.marker.y, opts.marker.z);
    l = Math.min(l, m.x - 8); t = Math.min(t, m.y - 22); r = Math.max(r, m.x + 8); b = Math.max(b, m.y + 6);
  }
  if (!placed.length || !isFinite(l)) return undefined;
  const max = opts.maxEdge ?? 512;
  const pad = opts.pad ?? 12;
  const scale = Math.min(4, (max - pad * 2) / Math.max(r - l, b - t, 1));
  const W = Math.max(1, Math.round((r - l) * scale + pad * 2));
  const H = Math.max(1, Math.round((b - t) * scale + pad * 2));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  if (opts.background) { ctx.fillStyle = opts.background; ctx.fillRect(0, 0, W, H); }
  ctx.imageSmoothingQuality = 'high';
  const X = (x: number) => (x - l) * scale + pad;
  const Y = (y: number) => (y - t) * scale + pad;
  for (const p of placed) {
    const w = p.art.w * scale, h = p.art.h * scale;
    if (p.art.flipX) {
      ctx.save();
      ctx.translate(X(p.x) + w, Y(p.y));
      ctx.scale(-1, 1);
      ctx.drawImage(p.art.img, 0, 0, w, h);
      ctx.restore();
    } else ctx.drawImage(p.art.img, X(p.x), Y(p.y), w, h);
  }
  if (opts.marker) {
    const m = gridToScreen(opts.marker.x, opts.marker.y, opts.marker.z);
    const mx = X(m.x), my = Y(m.y);
    ctx.fillStyle = '#f2788f';
    ctx.strokeStyle = '#fffaf4';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.bezierCurveTo(mx - 9, my - 11, mx - 7, my - 20, mx, my - 20);
    ctx.bezierCurveTo(mx + 7, my - 20, mx + 9, my - 11, mx, my);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mx, my - 13, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#fffaf4';
    ctx.fill();
  }
  return canvas;
}
