/**
 * Paints the small SVG subset emitted by `renderPrims` straight onto a 2D canvas, synchronously.
 *
 * Scenery is authored with the same iso3d primitives as furniture, but the exterior is one
 * canvas that is built synchronously (scene, photos and thumbnails all need it at once), so it
 * cannot wait for an <img> to decode. The subset is: path, circle, ellipse, rect and opacity
 * groups. Clip paths (lathe primitives) are not supported; scenery models avoid them.
 */
type Op =
  | { k: 'path'; p: Path2D; fill?: string; stroke?: string; width: number; alpha: number }
  | { k: 'push'; alpha: number }
  | { k: 'pop' };

export interface PaintableArt {
  ops: Op[];
  /** Bounds in art px around the model origin (ground point = 0, 0). */
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const TAG = /<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g;
const ATTR = /([\w-]+)="([^"]*)"/g;

function attrs(src: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of src.matchAll(ATTR)) out[m[1]] = m[2];
  return out;
}

const num = (v: string | undefined, d = 0) => (v === undefined ? d : Number(v));
const paint = (v: string | undefined) => (v && v !== 'none' ? v : undefined);

export function compileSvg(svg: string): Op[] {
  const ops: Op[] = [];
  const stack: boolean[] = [];
  for (const m of svg.matchAll(TAG)) {
    const [, close, tag, rest, self] = m;
    if (tag === 'svg' || tag === 'defs') continue;
    if (tag === 'clipPath') throw new Error('svgPaint: clip paths are not supported');
    if (tag === 'g') {
      if (close) { if (stack.pop()) ops.push({ k: 'pop' }); continue; }
      const a = attrs(rest);
      if (a['clip-path']) throw new Error('svgPaint: clip paths are not supported');
      const pushed = a.opacity !== undefined;
      if (pushed) ops.push({ k: 'push', alpha: num(a.opacity, 1) });
      if (self) { if (pushed) ops.push({ k: 'pop' }); } else stack.push(pushed);
      continue;
    }
    if (close) continue;
    const a = attrs(rest);
    let p: Path2D;
    if (tag === 'path') p = new Path2D(a.d);
    else if (tag === 'circle' || tag === 'ellipse') {
      p = new Path2D();
      const rx = num(a.rx ?? a.r), ry = num(a.ry ?? a.r);
      p.ellipse(num(a.cx), num(a.cy), rx, ry, 0, 0, Math.PI * 2);
    } else if (tag === 'rect') {
      p = new Path2D();
      p.rect(num(a.x), num(a.y), num(a.width), num(a.height));
    } else continue;
    const op = { k: 'path' as const, p, fill: paint(a.fill), stroke: paint(a.stroke), width: num(a['stroke-width'], 1), alpha: num(a.opacity, 1) };
    // consecutive shapes with identical paint can share one fill call
    const last = ops[ops.length - 1];
    if (last?.k === 'path' && last.fill === op.fill && last.stroke === op.stroke && last.width === op.width && last.alpha === op.alpha) last.p.addPath(p);
    else ops.push(op);
  }
  return ops;
}

/** Draws `art` with its origin (the model's ground point) at (x, y), scaled by `s`. Paths are in projected model px. */
export function paintArt(c: CanvasRenderingContext2D, art: PaintableArt, x: number, y: number, s = 1) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  const alphas = [c.globalAlpha];
  for (const op of art.ops) {
    if (op.k === 'push') { alphas.push(alphas[alphas.length - 1] * op.alpha); continue; }
    if (op.k === 'pop') { if (alphas.length > 1) alphas.pop(); continue; }
    c.globalAlpha = alphas[alphas.length - 1] * op.alpha;
    if (op.fill) { c.fillStyle = op.fill; c.fill(op.p); }
    if (op.stroke) { c.strokeStyle = op.stroke; c.lineWidth = op.width; c.stroke(op.p); }
  }
  c.restore();
}
