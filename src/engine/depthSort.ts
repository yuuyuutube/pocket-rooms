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
 *
 * STAGE 4.7: candidate pairs come from a grid over the screen rectangles instead of every
 * pair, and the ready list is a heap, so a 24×24 room with 1000+ blocks sorts in a few ms.
 * The edges and the tie-break are exactly those of the all-pairs version (tests/engine.test.ts
 * compares both on random rooms), so the draw order is unchanged.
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

  // parent / child pairs: always ordered, whatever the rectangles
  const related = new Set<number>();
  const pairKey = (i: number, j: number) => (i < j ? i * n + j : j * n + i);
  for (let j = 0; j < n; j++) {
    const b = items[j];
    for (const aid of b.ancestors) {
      const i = idx.get(aid);
      if (i === undefined || i === j) continue;
      const k = pairKey(i, j);
      if (related.has(k)) continue;
      related.add(k);
      if (b.behind?.includes(aid)) addEdge(j, i);
      else addEdge(i, j);
    }
  }

  // everything else: only pairs whose screen rectangles overlap
  let sw = 0, sh = 0;
  for (const r of rects) { sw += r.right - r.left; sh += r.bottom - r.top; }
  const cell = Math.max(16, n ? Math.max(sw, sh) / n : 16);
  const grid = new Map<string, number[]>();
  const cellsOf = (r: (typeof rects)[number]) => {
    const keys: string[] = [];
    const cx0 = Math.floor(r.left / cell), cx1 = Math.floor(r.right / cell);
    const cy0 = Math.floor(r.top / cell), cy1 = Math.floor(r.bottom / cell);
    for (let cx = cx0; cx <= cx1; cx++) for (let cy = cy0; cy <= cy1; cy++) keys.push(`${cx},${cy}`);
    return keys;
  };
  const cells = rects.map(cellsOf);
  cells.forEach((keys, i) => { for (const k of keys) { const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); } });
  const seen = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    for (const key of cells[i]) {
      for (const j of grid.get(key)!) {
        if (j <= i || seen[j] === i) continue;
        seen[j] = i;
        if (related.has(pairKey(i, j))) continue;
        const ra = rects[i];
        const rb = rects[j];
        if (ra.right <= rb.left + EPS || rb.right <= ra.left + EPS || ra.bottom <= rb.top + EPS || rb.bottom <= ra.top + EPS) continue;
        const a = items[i];
        const b = items[j];
        // Items stacked on a common ancestor are compared by their own boxes; others by
        // their top-level roots so a cup never sorts in front of a sofa its table is behind.
        const ra0 = rootIndex(items, i, idx);
        const rb0 = rootIndex(items, j, idx);
        const c =
          ra0 !== rb0 && !b.ancestors.includes(items[ra0].id) && !a.ancestors.includes(items[rb0].id)
            ? compareBoxes(items[ra0].box, items[rb0].box) || compareBoxes(a.box, b.box)
            : compareBoxes(a.box, b.box);
        if (c < 0) addEdge(i, j);
        else if (c > 0) addEdge(j, i);
      }
    }
  }

  const prio = items.map((i) => priority(i.box));
  const before = (a: number, b: number) => prio[a] < prio[b] || (prio[a] === prio[b] && items[a].id < items[b].id);
  const done = new Array<boolean>(n).fill(false);
  const order: string[] = [];
  const ready = new MinHeap(before);
  for (let i = 0; i < n; i++) if (indeg[i] === 0) ready.push(i);

  while (order.length < n) {
    let next: number;
    if (ready.size) next = ready.pop();
    else {
      // Cycle: pick the remaining node with the lowest priority.
      next = -1;
      for (let i = 0; i < n; i++) if (!done[i] && (next < 0 || before(i, next))) next = i;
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

class MinHeap {
  private a: number[] = [];
  constructor(private less: (x: number, y: number) => boolean) {}
  get size() { return this.a.length; }
  push(v: number) {
    const a = this.a;
    a.push(v);
    for (let i = a.length - 1; i > 0;) {
      const p = (i - 1) >> 1;
      if (!this.less(a[i], a[p])) break;
      [a[i], a[p]] = [a[p], a[i]];
      i = p;
    }
  }
  pop(): number {
    const a = this.a;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      for (let i = 0; ;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < a.length && this.less(a[l], a[m])) m = l;
        if (r < a.length && this.less(a[r], a[m])) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top;
  }
}

function rootIndex(items: SortItem[], i: number, idx: Map<string, number>): number {
  const anc = items[i].ancestors;
  if (!anc.length) return i;
  return idx.get(anc[anc.length - 1]) ?? i;
}
