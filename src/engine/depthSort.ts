import { EPS } from './config';
import type { AABB } from './geometry';
import { boxScreenRect } from './iso';
import type { FurnitureDefinition } from '../model/types';

export interface SortItem {
  id: string;
  /** Box used for ordering (flat wall items collapse onto their wall plane). */
  box: AABB;
  /** Ancestor chain, nearest first. Descendants draw after ancestors unless listed in `behind`. */
  ancestors: string[];
  /** Ancestors whose art hides this item (it sits inside them): drawn before those instead. */
  behind?: string[];
}

/**
 * True when a surface is covered by the item's own geometry (a lower shelf with a plank or
 * another surface above it) and the item's open front faces away from the viewer. Rotation 0
 * faces +y (lower-left) by convention, 1 faces +x; at 2 and 3 the viewer sees the back and
 * sides, so whatever sits inside is hidden behind them rather than drawn on top.
 */
export function hiddenInside(def: FurnitureDefinition, absRot: number, surfaceId: string | undefined): boolean {
  if (absRot % 4 < 2 || !surfaceId) return false;
  const s = def.surfaces.find((x) => x.id === surfaceId);
  if (!s || s.kind === 'ground') return false;
  const over = (r: { x0: number; y0: number; x1: number; y1: number }) => r.x0 < s.rect.x1 && r.x1 > s.rect.x0 && r.y0 < s.rect.y1 && r.y1 > s.rect.y0;
  return def.surfaces.some((o) => o !== s && o.z > s.z + EPS && over(o.rect))
    || (def.collisionVolumes ?? []).some((b) => b.z0 > s.z - EPS && over(b));
}

/**
 * Returns <0 when a must be drawn before b, >0 when after, 0 when unrelated.
 * Uses the first separating axis: +x and +y point toward the viewer, +z up.
 */
export function compareBoxes(a: AABB, b: AABB): number {
  if (a.x1 <= b.x0 + EPS) return -1;
  if (b.x1 <= a.x0 + EPS) return 1;
  if (a.y1 <= b.y0 + EPS) return -1;
  if (b.y1 <= a.y0 + EPS) return 1;
  if (a.z1 <= b.z0 + EPS) return -1;
  if (b.z1 <= a.z0 + EPS) return 1;
  // Interpenetrating boxes: fall back to centre depth.
  const da = a.x0 + a.x1 + a.y0 + a.y1 + (a.z0 + a.z1) * 0.5;
  const db = b.x0 + b.x1 + b.y0 + b.y1 + (b.z0 + b.z1) * 0.5;
  return da === db ? 0 : da < db ? -1 : 1;
}

const priority = (b: AABB) => b.x0 + b.x1 + b.y0 + b.y1 + b.z0 * 0.01;

/**
 * Stable topological depth sort. Only pairs whose screen rectangles overlap
 * get an ordering edge; cycles (rare, interpenetrating art) are broken by priority.
 */
export function depthSort(items: SortItem[]): string[] {
  const n = items.length;
  const rects = items.map((i) => boxScreenRect(i.box.x0, i.box.y0, i.box.z0, i.box.x1, i.box.y1, i.box.z1));
  const out: number[][] = items.map(() => []);
  const indeg = new Array<number>(n).fill(0);
  const idx = new Map(items.map((it, i) => [it.id, i]));

  const addEdge = (from: number, to: number) => {
    out[from].push(to);
    indeg[to]++;
  };

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = items[i];
      const b = items[j];
      if (b.ancestors.includes(a.id)) { if (b.behind?.includes(a.id)) addEdge(j, i); else addEdge(i, j); continue; }
      if (a.ancestors.includes(b.id)) { if (a.behind?.includes(b.id)) addEdge(i, j); else addEdge(j, i); continue; }
      const ra = rects[i];
      const rb = rects[j];
      if (ra.right <= rb.left + EPS || rb.right <= ra.left + EPS || ra.bottom <= rb.top + EPS || rb.bottom <= ra.top + EPS) continue;
      // Items stacked on a common ancestor are compared by their own boxes; others by
      // their top-level roots so a cup never sorts in front of a sofa its table is behind.
      const ra0 = rootIndex(items, i, idx);
      const rb0 = rootIndex(items, j, idx);
      const c =
        ra0 !== rb0 && !items[j].ancestors.includes(items[ra0].id) && !items[i].ancestors.includes(items[rb0].id)
          ? compareBoxes(items[ra0].box, items[rb0].box) || compareBoxes(a.box, b.box)
          : compareBoxes(a.box, b.box);
      if (c < 0) addEdge(i, j);
      else if (c > 0) addEdge(j, i);
    }
  }

  const prio = items.map((i) => priority(i.box));
  const done = new Array<boolean>(n).fill(false);
  const order: string[] = [];
  const ready: number[] = [];
  for (let i = 0; i < n; i++) if (indeg[i] === 0) ready.push(i);

  const takeBest = (list: number[]) => {
    let bi = 0;
    for (let k = 1; k < list.length; k++) {
      const a = list[k];
      const b = list[bi];
      if (prio[a] < prio[b] || (prio[a] === prio[b] && items[a].id < items[b].id)) bi = k;
    }
    return list.splice(bi, 1)[0];
  };

  while (order.length < n) {
    let next: number;
    if (ready.length) next = takeBest(ready);
    else {
      // Cycle: pick the remaining node with the lowest priority.
      const rest: number[] = [];
      for (let i = 0; i < n; i++) if (!done[i]) rest.push(i);
      next = takeBest(rest);
    }
    if (done[next]) continue;
    done[next] = true;
    order.push(items[next].id);
    for (const t of out[next]) {
      indeg[t]--;
      if (indeg[t] === 0 && !done[t]) ready.push(t);
    }
  }
  return order;
}

function rootIndex(items: SortItem[], i: number, idx: Map<string, number>): number {
  const anc = items[i].ancestors;
  if (!anc.length) return i;
  return idx.get(anc[anc.length - 1]) ?? i;
}
