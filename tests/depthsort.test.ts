import { describe, expect, it } from 'vitest';
import { compareBoxes, depthSort, type SortItem } from '../src/engine/depthSort';
import { boxScreenRect } from '../src/engine/iso';
import { EPS } from '../src/engine/config';
import type { AABB } from '../src/engine/geometry';

/** The all-pairs depth sort as it was before STAGE 4.7: the reference for the faster one. */
function reference(items: SortItem[]): string[] {
  const n = items.length;
  const rects = items.map((i) => boxScreenRect(i.box.x0, i.box.y0, i.box.z0, i.box.x1, i.box.y1, i.box.z1));
  const out: number[][] = items.map(() => []);
  const indeg = new Array<number>(n).fill(0);
  const idx = new Map(items.map((it, i) => [it.id, i]));
  const root = (i: number) => { const a = items[i].ancestors; return a.length ? idx.get(a[a.length - 1]) ?? i : i; };
  const edge = (f: number, t: number) => { out[f].push(t); indeg[t]++; };
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = items[i], b = items[j];
      if (b.ancestors.includes(a.id)) { if (b.behind?.includes(a.id)) edge(j, i); else edge(i, j); continue; }
      if (a.ancestors.includes(b.id)) { if (a.behind?.includes(b.id)) edge(i, j); else edge(j, i); continue; }
      const ra = rects[i], rb = rects[j];
      if (ra.right <= rb.left + EPS || rb.right <= ra.left + EPS || ra.bottom <= rb.top + EPS || rb.bottom <= ra.top + EPS) continue;
      const ra0 = root(i), rb0 = root(j);
      const c = ra0 !== rb0 && !b.ancestors.includes(items[ra0].id) && !a.ancestors.includes(items[rb0].id)
        ? compareBoxes(items[ra0].box, items[rb0].box) || compareBoxes(a.box, b.box)
        : compareBoxes(a.box, b.box);
      if (c < 0) edge(i, j); else if (c > 0) edge(j, i);
    }
  }
  const prio = items.map((i) => i.box.x0 + i.box.x1 + i.box.y0 + i.box.y1 + i.box.z0 * 0.01);
  const done = new Array<boolean>(n).fill(false);
  const order: string[] = [];
  const ready: number[] = [];
  for (let i = 0; i < n; i++) if (indeg[i] === 0) ready.push(i);
  const best = (l: number[]) => { let bi = 0; for (let k = 1; k < l.length; k++) { const a = l[k], b = l[bi]; if (prio[a] < prio[b] || (prio[a] === prio[b] && items[a].id < items[b].id)) bi = k; } return l.splice(bi, 1)[0]; };
  while (order.length < n) {
    let next: number;
    if (ready.length) next = best(ready);
    else { const rest: number[] = []; for (let i = 0; i < n; i++) if (!done[i]) rest.push(i); next = best(rest); }
    if (done[next]) continue;
    done[next] = true;
    order.push(items[next].id);
    for (const t of out[next]) { indeg[t]--; if (indeg[t] === 0 && !done[t]) ready.push(t); }
  }
  return order;
}

const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

/** A random room: floor furniture, floating blocks, interpenetrating art, carried items (some inside shelves). */
function randomScene(seed: number, n: number, size = 12): SortItem[] {
  const r = rng(seed);
  const items: SortItem[] = [];
  for (let k = 0; k < n; k++) {
    const id = `i${String(k).padStart(4, '0')}`;
    const parent = k > 4 && r() < 0.25 ? items[Math.floor(r() * k)] : undefined;
    let box: AABB;
    if (parent) {
      const p = parent.box;
      const w = Math.min(0.5, p.x1 - p.x0), d = Math.min(0.5, p.y1 - p.y0);
      const x0 = p.x0 + r() * (p.x1 - p.x0 - w), y0 = p.y0 + r() * (p.y1 - p.y0 - d);
      box = { x0, y0, z0: p.z1, x1: x0 + w, y1: y0 + d, z1: p.z1 + 0.3 + r() * 0.5 };
    } else {
      const w = 1 + Math.floor(r() * 3) * (r() < 0.3 ? 0.5 : 1), d = 1 + Math.floor(r() * 2), h = r() < 0.3 ? 0.125 : 0.5 + r() * 2;
      const x0 = Math.floor(r() * (size - w)) + (r() < 0.1 ? 0.3 : 0), y0 = Math.floor(r() * (size - d)), z0 = r() < 0.4 ? Math.floor(r() * 8) / 2 : 0;
      box = { x0, y0, z0, x1: x0 + w, y1: y0 + d, z1: z0 + h };
    }
    const ancestors = parent ? [parent.id, ...parent.ancestors] : [];
    items.push({ id, box, ancestors, ...(parent && r() < 0.2 ? { behind: [parent.id] } : {}) });
  }
  // a different array order than creation order, like a real room after edits
  return items.sort(() => r() - 0.5);
}

describe('depth sort at scale (STAGE 4.7)', () => {
  it('draws in exactly the same order as the all-pairs sort, on many random rooms', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const scene = randomScene(seed, 20 + (seed % 7) * 25);
      expect(depthSort(scene), `seed ${seed}`).toEqual(reference(scene));
    }
  });

  it('a 24×24 room with 1152 blocks sorts in a fraction of the all-pairs time, same order', () => {
    const items: SortItem[] = [];
    for (let x = 0; x < 24; x++) for (let y = 0; y < 24; y++) for (let z = 0; z < 2; z++) items.push({ id: `c-${x}-${y}-${z}`, box: { x0: x, y0: y, z0: z, x1: x + 1, y1: y + 1, z1: z + 1 }, ancestors: [] });
    const t0 = performance.now();
    const fast = depthSort(items);
    const t1 = performance.now();
    const slow = reference(items);
    const t2 = performance.now();
    expect(fast).toEqual(slow);
    expect(t1 - t0).toBeLessThan(t2 - t1);
    // every block draws after the blocks behind and below it
    const at = new Map(fast.map((id, i) => [id, i]));
    expect(at.get('c-0-0-0')).toBe(0);
    expect(at.get('c-5-5-1')!).toBeGreaterThan(at.get('c-5-5-0')!);
    expect(at.get('c-6-5-0')!).toBeGreaterThan(at.get('c-5-5-0')!);
  });
});
