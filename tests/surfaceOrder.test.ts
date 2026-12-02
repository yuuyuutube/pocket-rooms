import { describe, expect, it } from 'vitest';
import { box, prismY, proj, renderPrims, roundRect, type P2, type P3 } from '../src/art/iso3d';
import { orderSurfaces, type PaintSurface } from '../src/art/surfaceOrder';

/** Non-zero winding fill, sampled without depending on a browser or SVG snapshots. */
function winding(points: P2[], [x, y]: P2): number {
  let count = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const cross = (b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1]);
    if (a[1] <= y && b[1] > y && cross > 0) count++;
    if (a[1] > y && b[1] <= y && cross < 0) count--;
  }
  return count;
}

function svgPaint(svg: string, point: P2): string | undefined {
  let paint: string | undefined;
  for (const tag of svg.match(/<path\b[^>]*>/g) ?? []) {
    const d = tag.match(/\bd="([^"]+)"/)?.[1];
    const fill = tag.match(/\bfill="([^"]+)"/)?.[1];
    if (!d || !fill || fill === 'none') continue;
    const count = (d.match(/M[^M]+/g) ?? []).reduce((sum, part) => {
      const coords = (part.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
      const points: P2[] = [];
      for (let i = 0; i < coords.length; i += 2) points.push([coords[i], coords[i + 1]]);
      return sum + winding(points, point);
    }, 0);
    if (count) paint = fill;
  }
  return paint;
}

describe('furniture surface visibility', () => {
  it('keeps a coplanar backrest/post overlap opaque despite opposite authoring winding', () => {
    const wood = '#dba75c';
    const parts = [
      box(-0.33, -0.35, 0.32, -0.23, -0.26, 0.74, wood),
      prismY(roundRect(-0.37, 0.57, 0.37, 1.02, 0.18, 8), -0.36, -0.26, wood),
    ];
    const art = renderPrims(parts, 0, 3, true);
    expect(svgPaint(art.svg, proj([-0.28, -0.26, 0.69]))).toBe(wood);
  });

  it('shows the nearer surface on either side of a crossing, regardless of input order', () => {
    const surfaces: PaintSurface[] = [
      { points: [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]], fill: 'floor' },
      { points: [[0, -1, -1], [0, 1, -1], [0, 1, 1], [0, -1, 1]], fill: 'wall' },
    ];
    const samples: Array<{ ray: P3; expected: string }> = [
      { ray: [-0.4, 0, 0], expected: 'wall' },
      { ray: [0.4, 0, 0], expected: 'floor' },
    ];
    for (const input of [surfaces, surfaces.slice().reverse()]) {
      const ordered = orderSurfaces(input);
      expect(ordered.length).toBeGreaterThan(2);
      for (const sample of samples) {
        const pixel = proj(sample.ray);
        const hits = ordered.filter((s) => winding(s.points.map(proj), pixel));
        expect(hits.at(-1)?.fill).toBe(sample.expected);
      }
    }
  });
});
