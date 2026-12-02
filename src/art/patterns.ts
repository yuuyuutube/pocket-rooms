import { lighten } from './color';
import type { P3, PolyPrim } from './iso3d';
import { splitSurface, type PaintSurface } from './surfaceOrder';

const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Equal physical spacing on each fabric face, including curved armrest edges. */
export function plaidFabric(prim: PolyPrim, step = 0.15): PolyPrim {
  const center = prim.verts.reduce((a, b) => a.map((n, i) => n + b[i]) as P3, [0, 0, 0] as P3).map((n) => n / prim.verts.length) as P3;
  const decals = [...prim.decals];
  for (const face of prim.faces) {
    const points = face.map((i) => prim.verts[i]);
    const n: P3 = [0, 0, 0];
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length];
      n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    });
    const length = Math.hypot(...n);
    if (length < 1e-9) continue;
    for (let i = 0; i < 3; i++) n[i] /= length;
    const fc = points.reduce((a, b) => a.map((v, i) => v + b[i] / points.length) as P3, [0, 0, 0] as P3);
    if (dot(n, fc.map((v, i) => v - center[i]) as P3) < 0) for (let i = 0; i < 3; i++) n[i] *= -1;
    if (n[2] < -0.5) continue;
    const side = Math.hypot(n[0], n[1]);
    const axes: P3[] = n[2] > 0.7 ? [[1, 0, 0], [0, 1, 0]] : [[-n[1] / side, n[0] / side, 0], [0, 0, 1]];
    const paint = (axis: P3, start: number, width: number, fill: string) => {
      let region: PaintSurface | undefined = { points, fill };
      region = splitSurface(region, axis, start).front;
      if (region) region = splitSurface(region, axis, start + width).back;
      if (region && region.points.length >= 3) decals.push({ pts: region.points.map((p): P3 => p.map((v, i) => v + n[i] * 0.001) as P3), fill, normal: n, tone: true });
    };
    for (const axis of axes) {
      const coords = points.map((p) => dot(p, axis));
      for (let t = Math.floor(Math.min(...coords) / step) * step; t < Math.max(...coords); t += step) {
        paint(axis, t, 0.035, lighten(prim.color, 0.16));
        paint(axis, t + 0.014, 0.007, lighten(prim.color, 0.46));
      }
    }
  }
  return { ...prim, decals };
}
