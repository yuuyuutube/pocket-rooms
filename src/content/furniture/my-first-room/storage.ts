import { ball, box, curvedFront, ellipsoid, frontRect, rbox, type Prim, type Decal, type P3 } from '../../../art/iso3d';
import { lighten, rgba, shade } from '../../../art/color';
import { builtIn, surface } from '../../define';
import { C, SERIES_ID, rng } from './palette';
import { leg } from './tables';

const BOOK_COLORS = [C.coral, C.sky, C.butter, C.mint, C.lavender, C.pink, C.navy, C.teal, C.cream, C.rose];

/** A row of books standing on a shelf between x0..x1 at height z. */
function bookRow(x0: number, x1: number, z: number, maxH: number, y0: number, y1: number, seed: number): Prim[] {
  const r = rng(seed);
  const out: Prim[] = [];
  let x = x0 + 0.02;
  while (x < x1 - 0.06) {
    if (r() < 0.12) { x += 0.08; continue; }
    const w = 0.08 + r() * 0.06;
    if (x + w > x1 - 0.01) break;
    const h = maxH * (0.68 + r() * 0.3);
    const col = BOOK_COLORS[Math.floor(r() * BOOK_COLORS.length)];
    const dy = r() * 0.04;
    const decals: Decal[] = [
      { pts: frontRect(x + 0.008, z + h * 0.72, x + w - 0.008, z + h * 0.8, y1 - dy + 0.001), fill: rgba('#fffaf0', 0.75) },
      { pts: frontRect(x + 0.008, z + h * 0.16, x + w - 0.008, z + h * 0.2, y1 - dy + 0.001), fill: rgba('#fffaf0', 0.5) },
    ];
    out.push(box(x, y0, z, x + w, y1 - dy, z + h, col, { decals }));
    x += w + 0.012;
  }
  return out;
}

export const bookcase = builtIn({
  id: 'mfr-bookcase',
  joinedSurfaces: true,
  name: '書櫃',
  category: 'storage',
  collectionId: SERIES_ID,
  tags: ['收納', '書'],
  footprint: { w: 2, d: 1 },
  height: 1.92,
  surfaces: [surface('top', 0.06, 0.08, 1.94, 0.74, 1.92, ['small', 'appliance', 'soft'])],
  variants: [
    { id: 'oak', swatch: C.woodLight, params: { wood: C.woodLight } },
    { id: 'walnut', swatch: C.wood, params: { wood: C.wood } },
    { id: 'white', swatch: '#f3ece2', params: { wood: '#f3ece2' } },
  ],
  model: (p) => {
    const wood = p.wood ?? C.woodLight;
    const inner = shade(wood, 0.22);
    const y0 = -0.42;
    const y1 = 0.22;
    const shelves = [0.08, 0.55, 1.02, 1.46];
    const prims: Prim[] = [
      box(-0.88, y0, 0.0, 0.88, y0 + 0.05, 1.86, inner, { outline: false }),
      box(-0.96, y0, 0, -0.88, y1, 1.86, wood),
      box(0.88, y0, 0, 0.96, y1, 1.86, wood),
      rbox(-0.99, y0 - 0.03, 1.86, 0.99, y1 + 0.04, 1.92, 0.03, wood, { top: lighten(wood, 0.15) }),
      box(-0.88, y0 + 0.05, 0, 0.88, y1, 0.08, shade(wood, 0.1)),
    ];
    shelves.slice(1).forEach((z) => prims.push(box(-0.88, y0 + 0.05, z, 0.88, y1, z + 0.045, wood)));
    shelves.forEach((z, i) => {
      const top = i === 0 ? z : z + 0.045;
      const next = shelves[i + 1] ?? 1.86;
      if (i === 2) {
        prims.push(...bookRow(-0.88, -0.05, top, next - top - 0.05, y0 + 0.08, y1 - 0.04, 31 + i));
        prims.push(...globe(0.45, -0.1, top));
      } else {
        prims.push(...bookRow(-0.88, 0.88, top, next - top - 0.05, y0 + 0.08, y1 - 0.04, 17 + i * 7));
      }
    });
    return prims;
  },
});

function globe(x: number, y: number, z: number): Prim[] {
  const center: P3 = [x, y, z + 0.16], radii: P3 = [0.11, 0.11, 0.125];
  return [
    rbox(x - 0.05, y - 0.05, z, x + 0.05, y + 0.05, z + 0.05, 0.02, C.gold),
    ellipsoid(center, radii, C.sky, { decals: [
      ...curvedFront(center, radii, x - 0.025, z + 0.17, 0.045, 0.06, C.leaf),
      ...curvedFront(center, radii, x + 0.04, z + 0.2, 0.025, 0.035, C.leaf),
    ] }),
  ];
}

function doorPanel(x0: number, x1: number, z0: number, z1: number, yf: number, col: string): Decal[] {
  const ins = 0.05;
  return [
    { pts: frontRect(x0, z0, x1, z1, yf), fill: shade(col, 0.1), tone: true },
    { pts: frontRect(x0 + ins, z0 + ins, x1 - ins, z1 - ins, yf + 0.001), fill: lighten(col, 0.08), tone: true },
  ];
}

export const lowCabinet = builtIn({
  id: 'mfr-low-cabinet',
  name: '矮櫃',
  category: 'storage',
  collectionId: SERIES_ID,
  tags: ['收納', '電視櫃'],
  footprint: { w: 2, d: 1 },
  height: 0.6,
  surfaces: [surface('top', 0.05, 0.08, 1.95, 0.8, 0.6, ['small', 'appliance', 'soft'])],
  variants: [
    { id: 'oak-mint', swatch: C.mint, params: { wood: C.woodLight, door: C.mint } },
    { id: 'walnut-cream', swatch: C.cream, params: { wood: C.wood, door: C.cream } },
    { id: 'white-pink', swatch: C.pink, params: { wood: '#f3ece2', door: C.pink } },
  ],
  model: (p) => {
    const wood = p.wood ?? C.woodLight;
    const door = p.door ?? C.mint;
    const yf = 0.301;
    const decals: Decal[] = [
      ...doorPanel(-0.88, -0.32, 0.36, 0.5, yf, wood),
      ...doorPanel(-0.88, -0.32, 0.16, 0.32, yf, wood),
      ...doorPanel(-0.27, 0.29, 0.16, 0.5, yf, door),
      ...doorPanel(0.33, 0.88, 0.16, 0.5, yf, door),
    ];
    const knobs: Prim[] = [
      ball(-0.6, 0.33, 0.43, 0.025, C.gold),
      ball(-0.6, 0.33, 0.24, 0.025, C.gold),
      ball(0.22, 0.33, 0.33, 0.025, C.gold),
      ball(0.4, 0.33, 0.33, 0.025, C.gold),
    ];
    return [
      ...[[-0.86, -0.34], [0.86, -0.34], [-0.86, 0.24], [0.86, 0.24]].map(([x, y]) => leg(x, y, 0, 0.1, 0.06, C.woodDark, 1.5)),
      rbox(-0.94, -0.4, 0.1, 0.94, 0.3, 0.54, 0.03, wood, { decals }),
      ...knobs,
      rbox(-0.98, -0.44, 0.54, 0.98, 0.33, 0.6, 0.03, lighten(wood, 0.05), { top: lighten(wood, 0.18) }),
    ];
  },
});

export const wardrobe = builtIn({
  id: 'mfr-wardrobe',
  name: '衣櫃',
  category: 'storage',
  collectionId: SERIES_ID,
  tags: ['收納', '臥室'],
  footprint: { w: 2, d: 1 },
  height: 2.1,
  surfaces: [surface('top', 0.06, 0.08, 1.94, 0.82, 2.1, ['small', 'soft', 'appliance'])],
  variants: [
    { id: 'cream', swatch: C.cream, params: { wood: '#f4e7d2', trim: C.woodLight } },
    { id: 'oak', swatch: C.woodLight, params: { wood: C.woodLight, trim: C.wood } },
    { id: 'sky', swatch: C.sky, params: { wood: '#cfe5f4', trim: C.white } },
  ],
  model: (p) => {
    const wood = p.wood ?? '#f4e7d2';
    const trim = p.trim ?? C.woodLight;
    const yf = 0.321;
    const mirror: Decal[] = [
      { pts: frontRect(0.12, 0.45, 0.78, 1.72, yf + 0.002), fill: '#d6ecf7', stroke: rgba(shade(trim, 0.4), 0.8), width: 1.2 },
      { pts: [[0.2, yf + 0.003, 1.2], [0.36, yf + 0.003, 1.55], [0.42, yf + 0.003, 1.55], [0.26, yf + 0.003, 1.2]], fill: rgba('#ffffff', 0.7) },
      { pts: [[0.3, yf + 0.003, 0.9], [0.5, yf + 0.003, 1.3], [0.54, yf + 0.003, 1.3], [0.34, yf + 0.003, 0.9]], fill: rgba('#ffffff', 0.5) },
    ];
    return [
      ...[[-0.86, -0.34], [0.86, -0.34], [-0.86, 0.26], [0.86, 0.26]].map(([x, y]) => leg(x, y, 0, 0.12, 0.07, shade(trim, 0.1), 1.4)),
      rbox(-0.94, -0.42, 0.12, 0.94, 0.32, 1.98, 0.03, wood, {
        decals: [
          ...doorPanel(-0.9, -0.02, 0.18, 1.92, yf, wood),
          ...doorPanel(0.02, 0.9, 0.18, 1.92, yf, wood),
          ...doorPanel(-0.78, -0.14, 1.3, 1.78, yf + 0.001, lighten(wood, 0.05)),
          ...doorPanel(-0.78, -0.14, 0.32, 1.18, yf + 0.001, lighten(wood, 0.05)),
          ...mirror,
        ],
      }),
      ball(-0.08, 0.35, 1.05, 0.03, C.gold),
      ball(0.08, 0.35, 1.05, 0.03, C.gold),
      rbox(-0.99, -0.47, 1.98, 0.99, 0.37, 2.1, 0.03, trim, { top: lighten(trim, 0.15) }),
    ];
  },
});
