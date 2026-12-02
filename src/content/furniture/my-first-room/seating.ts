import { archShape, box, circ3, prismY, rbox, roundRect, type P3, type Prim } from '../../../art/iso3d';
import { lighten, shade } from '../../../art/color';
import { builtIn, surface } from '../../define';
import { C, SERIES_ID, heartXZ } from './palette';
import { leg } from './tables';

const foot = (x: number, y: number, color: string): Prim => rbox(x - 0.055, y - 0.055, 0, x + 0.055, y + 0.055, 0.1, 0.025, color);
const tuft = (x: number, y: number, z: number, color: string) => ({
  pts: circ3([x, y, z], [1, 0, 0], [0, 0, 1], 0.018, 10),
  fill: shade(color, 0.18), normal: [0, 1, 0] as P3,
});

export const diningChair = builtIn({
  id: 'mfr-dining-chair', name: '木製餐椅', category: 'table', collectionId: SERIES_ID,
  joinedSurfaces: true,
  tags: ['椅子', '木製'], footprint: { w: 1, d: 1 }, height: 1.02,
  surfaces: [surface('seat', 0.15, 0.22, 0.85, 0.84, 0.48, ['soft'])],
  variants: [
    { id: 'oak-pink', swatch: C.pink, params: { wood: C.woodLight, cushion: C.pink } },
    { id: 'oak-mint', swatch: C.mint, params: { wood: C.woodLight, cushion: C.mint } },
    { id: 'walnut-butter', swatch: C.butter, params: { wood: C.wood, cushion: C.butter } },
  ],
  model: (p) => {
    const wood = p.wood ?? C.woodLight, cushion = p.cushion ?? C.pink;
    return [
      ...[[-0.29, -0.27], [0.29, -0.27], [-0.29, 0.28], [0.29, 0.28]].map(([x, y]) => leg(x, y, 0, 0.32, 0.105, shade(wood, 0.08), 1.15)),
      rbox(-0.38, -0.35, 0.32, 0.38, 0.36, 0.39, 0.09, wood),
      rbox(-0.35, -0.28, 0.39, 0.35, 0.34, 0.48, 0.12, cushion, { top: lighten(cushion, 0.12) }),
      box(-0.33, -0.35, 0.32, -0.23, -0.26, 0.74, wood),
      box(0.23, -0.35, 0.32, 0.33, -0.26, 0.74, wood),
      prismY(roundRect(-0.37, 0.57, 0.37, 1.02, 0.18, 8), -0.36, -0.26, wood, {
        decals: [{ pts: heartXZ(0, 0.8, 0.105).map(([x, z]): P3 => [x, -0.259, z]), fill: cushion }],
      }),
    ];
  },
});

function sofaModel(width: number) {
  return (p: Record<string, string>): Prim[] => {
    const fab = p.fabric ?? C.coral, hw = width / 2 - 0.03;
    const n = Math.round(width), cw = (2 * (hw - 0.22)) / n;
    return [
      foot(-hw + 0.12, -0.32, C.woodDark), foot(hw - 0.12, -0.32, C.woodDark),
      foot(-hw + 0.12, 0.32, C.woodDark), foot(hw - 0.12, 0.32, C.woodDark),
      rbox(-hw, -0.46, 0.07, hw, 0.46, 0.32, 0.14, shade(fab, 0.06)),
      prismY(roundRect(-hw, 0.3, hw, 1.04, 0.23, 8), -0.46, -0.22, fab, {
        decals: Array.from({ length: n }, (_, i) => tuft(-hw + 0.22 + cw * (i + 0.5), -0.219, 0.8, fab)),
      }),
      ...Array.from({ length: n }, (_, i) => {
        const x = -hw + 0.22 + i * cw;
        return rbox(x + 0.015, -0.22, 0.32, x + cw - 0.015, 0.43, 0.5, 0.13, lighten(fab, 0.08), { seg: 6 });
      }),
      rbox(-hw, -0.34, 0.25, -hw + 0.24, 0.46, 0.73, 0.12, fab, { top: lighten(fab, 0.12), seg: 6 }),
      rbox(hw - 0.24, -0.34, 0.25, hw, 0.46, 0.73, 0.12, fab, { top: lighten(fab, 0.12), seg: 6 }),
    ];
  };
}

export const loveseat = builtIn({
  id: 'mfr-loveseat', name: '雙人沙發', category: 'sofa', collectionId: SERIES_ID,
  joinedSurfaces: true,
  tags: ['沙發', '客廳'], footprint: { w: 2, d: 1 }, height: 1.04,
  surfaces: [surface('seat', 0.22, 0.3, 1.78, 0.9, 0.5, ['soft'])],
  variants: [
    { id: 'coral', swatch: C.coral, params: { fabric: C.coral } },
    { id: 'mint', swatch: C.mint, params: { fabric: C.mint } },
    { id: 'mustard', swatch: C.mustard, params: { fabric: C.mustard } },
    { id: 'navy', swatch: C.navy, params: { fabric: C.navy } },
  ], model: sofaModel(2),
});

export const armchair = builtIn({
  id: 'mfr-armchair', name: '單人扶手椅', category: 'sofa', collectionId: SERIES_ID,
  joinedSurfaces: true,
  tags: ['沙發', '椅子'], footprint: { w: 1, d: 1 }, height: 1.08,
  surfaces: [surface('seat', 0.26, 0.32, 0.74, 0.9, 0.5, ['soft'])],
  variants: [
    { id: 'mustard', swatch: C.mustard, params: { fabric: C.mustard } },
    { id: 'pink', swatch: C.pink, params: { fabric: C.pink } },
    { id: 'sky', swatch: C.sky, params: { fabric: C.sky } },
  ],
  model: (p) => {
    const fab = p.fabric ?? C.mustard;
    return [
      foot(-0.33, -0.3, C.woodDark), foot(0.33, -0.3, C.woodDark), foot(-0.33, 0.3, C.woodDark), foot(0.33, 0.3, C.woodDark),
      rbox(-0.46, -0.46, 0.07, 0.46, 0.46, 0.32, 0.17, shade(fab, 0.06)),
      prismY(archShape(-0.46, 0.46, 0.3, 1.08, 20), -0.46, -0.22, fab, { decals: [tuft(0, -0.219, 0.78, fab)] }),
      rbox(-0.25, -0.22, 0.32, 0.25, 0.43, 0.5, 0.14, lighten(fab, 0.08), { seg: 6 }),
      rbox(-0.46, -0.34, 0.25, -0.25, 0.46, 0.74, 0.105, fab, { top: lighten(fab, 0.12), seg: 6 }),
      rbox(0.25, -0.34, 0.25, 0.46, 0.46, 0.74, 0.105, fab, { top: lighten(fab, 0.12), seg: 6 }),
    ];
  },
});

function bedModel(width: number) {
  const hw = width / 2;
  return (p: Record<string, string>): Prim[] => {
    const duvet = p.duvet ?? C.pink, wood = p.wood ?? C.woodLight;
    const dots = [];
    for (let i = 0; i < Math.round(width * 3); i++) for (let j = 0; j < 3; j++) {
      const x = -hw + 0.19 + i * 0.3 + (j % 2) * 0.12;
      if (x < hw - 0.12) dots.push({ pts: circ3([x, 0.05 + j * 0.29, 0.561], [1, 0, 0], [0, 1, 0], 0.04, 12), fill: lighten(duvet, 0.55), normal: [0, 0, 1] as P3 });
    }
    return [
      ...[[-hw + 0.13, -0.76], [hw - 0.13, -0.76], [-hw + 0.13, 0.76], [hw - 0.13, 0.76]].map(([x, y]) => rbox(x - 0.065, y - 0.065, 0, x + 0.065, y + 0.065, 0.2, 0.025, C.woodDark)),
      rbox(-hw + 0.01, -0.9, 0.1, hw - 0.01, 0.9, 0.28, 0.08, wood),
      // One continuous mattress; the duvet and pillows rest above it.
      rbox(-hw + 0.04, -0.87, 0.28, hw - 0.04, 0.86, 0.45, 0.1, C.white, { top: C.white }),
      rbox(-hw + 0.03, -0.2, 0.45, hw - 0.03, 0.87, 0.56, 0.1, duvet, { decals: dots, top: lighten(duvet, 0.12), seg: 6 }),
      rbox(-hw + 0.03, -0.32, 0.45, hw - 0.03, -0.14, 0.58, 0.06, lighten(duvet, 0.45)),
      ...(width > 1.5
        ? [rbox(-hw + 0.1, -0.82, 0.45, -0.05, -0.42, 0.65, 0.16, C.paper, { seg: 6 }), rbox(0.05, -0.82, 0.45, hw - 0.1, -0.42, 0.65, 0.16, C.paper, { seg: 6 })]
        : [rbox(-0.38, -0.82, 0.45, 0.38, -0.42, 0.65, 0.16, C.paper, { seg: 6 })]),
      prismY(roundRect(-hw, 0.1, hw, 1.05, 0.24, 8), -1.0, -0.9, wood, {
        decals: [{ pts: roundRect(-hw + 0.12, 0.68, hw - 0.12, 0.94, 0.12, 8).map(([x, z]): P3 => [x, -0.899, z]), fill: lighten(wood, 0.2) }],
      }),
      prismY(roundRect(-hw, 0.1, hw, 0.4, 0.12, 6), 0.9, 1.0, wood),
    ];
  };
}
const bedVariants = [
  { id: 'pink', swatch: C.pink, params: { duvet: C.pink, wood: C.woodLight } },
  { id: 'sky', swatch: C.sky, params: { duvet: C.sky, wood: C.woodLight } },
  { id: 'butter', swatch: C.butter, params: { duvet: C.butter, wood: C.wood } },
  { id: 'lavender', swatch: C.lavender, params: { duvet: C.lavender, wood: C.white } },
];
export const bed = builtIn({
  id: 'mfr-bed', name: '單人床', category: 'bed', collectionId: SERIES_ID,
  joinedSurfaces: true,
  tags: ['床', '臥室'], footprint: { w: 1, d: 2 }, height: 1.05,
  surfaces: [surface('top', 0.06, 0.12, 0.94, 1.86, 0.58, ['soft'])],
  variants: bedVariants, model: bedModel(1),
});
export const doubleBed = builtIn({
  id: 'mfr-double-bed', name: '雙人床', category: 'bed', collectionId: SERIES_ID,
  joinedSurfaces: true,
  tags: ['床', '臥室'], footprint: { w: 2, d: 2 }, height: 1.05,
  surfaces: [surface('top', 0.08, 0.12, 1.92, 1.86, 0.58, ['soft'])],
  variants: bedVariants, model: bedModel(2),
});
