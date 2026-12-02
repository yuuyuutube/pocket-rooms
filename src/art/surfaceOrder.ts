import type { P3 } from './iso3d';

/** A filled surface, already rotated into the camera's world frame. */
export interface PaintSurface {
  points: P3[];
  fill: string;
  opacity?: number;
}

interface Plane { normal: P3; offset: number }
interface Branch {
  plane: Plane;
  surfaces: PaintSurface[];
  front?: Branch;
  back?: Branch;
}

const EPS = 1e-7;
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Cut a paint region on a plane, retaining its material on both sides. */
export function splitSurface(surface: PaintSurface, normal: P3, offset: number): { front?: PaintSurface; back?: PaintSurface } {
  const distances = surface.points.map((p) => dot(normal, p) - offset);
  if (!distances.some((d) => d < -EPS)) return { front: surface };
  if (!distances.some((d) => d > EPS)) return { back: surface };
  const positive: P3[] = [], negative: P3[] = [];
  for (let i = 0; i < surface.points.length; i++) {
    const a = surface.points[i], b = surface.points[(i + 1) % surface.points.length];
    const da = distances[i], db = distances[(i + 1) % distances.length];
    if (da >= -EPS) positive.push(a);
    if (da <= EPS) negative.push(a);
    if ((da > EPS && db < -EPS) || (da < -EPS && db > EPS)) {
      const t = da / (da - db);
      const cross: P3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      positive.push(cross); negative.push(cross);
    }
  }
  return { front: { ...surface, points: positive }, back: { ...surface, points: negative } };
}

function planeOf(points: P3[]): Plane | undefined {
  // Newell's normal also handles rounded polygons with collinear edge vertices.
  const normal: P3 = [0, 0, 0];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    normal[0] += (a[1] - b[1]) * (a[2] + b[2]);
    normal[1] += (a[2] - b[2]) * (a[0] + b[0]);
    normal[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const length = Math.hypot(...normal);
  if (length < EPS) return undefined;
  const n = normal.map((x) => x / length) as P3;
  return { normal: n, offset: dot(n, points[0]) };
}

function insert(tree: Branch | undefined, surface: PaintSurface): Branch | undefined {
  if (!tree) {
    const plane = planeOf(surface.points);
    return plane ? { plane, surfaces: [surface] } : undefined;
  }
  const distances = surface.points.map((p) => dot(tree.plane.normal, p) - tree.plane.offset);
  const front = distances.some((d) => d > EPS), back = distances.some((d) => d < -EPS);
  if (!front && !back) tree.surfaces.push(surface);
  else if (!back) tree.front = insert(tree.front, surface);
  else if (!front) tree.back = insert(tree.back, surface);
  else {
    // Split a crossing face at the join instead of choosing one order for its
    // whole bounding box. Both fragments keep their original paint value.
    const parts = splitSurface(surface, tree.plane.normal, tree.plane.offset);
    if (parts.front) tree.front = insert(tree.front, parts.front);
    if (parts.back) tree.back = insert(tree.back, parts.back);
  }
  return tree;
}

/** BSP painter order for opaque, intersecting parts of a single furniture item.
 * Camera rays are parallel to [1,1,1]. Room/instance sorting is unaffected.
 */
export function orderSurfaces(surfaces: PaintSurface[]): PaintSurface[] {
  let tree: Branch | undefined;
  for (const surface of surfaces) tree = insert(tree, surface);
  const ordered: PaintSurface[] = [];
  function visit(branch: Branch | undefined) {
    if (!branch) return;
    const cameraInFront = dot(branch.plane.normal, [1, 1, 1]) >= 0;
    visit(cameraInFront ? branch.back : branch.front);
    ordered.push(...branch.surfaces);
    visit(cameraInFront ? branch.front : branch.back);
  }
  visit(tree);
  return ordered;
}
