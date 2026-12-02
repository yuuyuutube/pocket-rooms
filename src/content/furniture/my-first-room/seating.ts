import { archShape, box, circ3, lathe, prismY, rbox, roundRect, type P3, type Prim } from '../../../art/iso3d';
import { lighten, rgba, shade } from '../../../art/color';
import { builtIn, surface } from '../../define';
import { C, SERIES_ID, heartXZ } from './palette';
import { leg } from './tables';

const foot = (x: number, y: number, color: string): Prim => lathe(x, y, 0, [[0, 0.035], [0.09, 0.05]], color);

const tuft = (x: number, y: number, z: number, color: string) => ({
  pts: circ3([x, y, z], [1, 0, 0], [0, 0, 1], 0.022, 10),
  fill: shade(color, 0.28),
  normal: [0, 1, 0] as P3,
});

export const diningChair = builtIn({
  id: 'mfr-dining-chair',
  name: '木製餐椅',
  category: 'table',
  collectionId: SERIES_ID,
  tags: ['椅子', '木製'],
  footprint: { w: 1, d: 1 },
  height: 1.0,
  surfaces: [surface('seat', 0.27, 0.34, 0.73, 0.76, 0.53, ['soft'])],
  variants: [
    { id: 'oak-pink', swatch: C.pink, params: { wood: C.woodLight, cushion: C.pink } },
    { id: 'oak-mint', swatch: C.mint, params: { wood: C.woodLight, cushion: C.mint } },
    { id: 'walnut-butter', swatch: C.butter, params: { wood: C.wood, cushion: C.butter } },
  ],
  model: (p) => {
    const wood = p.wood ?? C.woodLight;
    const cushion = p.cushion ?? C.pink;
    const legC = shade(wood, 0.1);
    return [
      ...[[-0.22, -0.2], [0.22, -0.2], [-0.22, 0.22], [0.22, 0.22]].map(([x, y]) => leg(x, y, 0, 0.42, 0.06, legC)),
      rbox(-0.28, -0.26, 0.42, 0.28, 0.28, 0.48, 0.06, wood, { top: lighten(wood, 0.15) }),
      rbox(-0.25, -0.17, 0.48, 0.25, 0.26, 0.54, 0.09, cushion, {
        decals: [{ pts: circ3([0, 0.04, 0.541], [1, 0, 0], [0, 1, 0], 0.02, 8), fill: shade(cushion, 0.3), normal: [0, 0, 1] }],
      }),
      box(-0.25, -0.26, 0.48, -0.19, -0.2, 0.62, legC),
      box(0.19, -0.26, 0.48, 0.25, -0.2, 0.62, legC),
      prismY(archShape(-0.27, 0.27, 0.62, 1.0, 12), -0.27, -0.2, wood, {
        top: lighten(wood, 0.12),
        decals: [{ pts: heartXZ(0, 0.8, 0.09).map(([x, z]): P3 => [x, -0.195, z]), fill: cushion, stroke: rgba(shade(cushion, 0.5), 0.8), width: 1 }],
      }),
    ];
  },
});

function sofaModel(width: number) {
  return (p: Record<string, string>): Prim[] => {
    const fab = p.fabric ?? C.coral;
    const hw = width / 2 - 0.04;
    const legC = p.legs ?? C.woodDark;
    const seat = lighten(fab, 0.06);
    const n = Math.round(width);
    const cw = (2 * (hw - 0.2)) / n;
    const cushions: Prim[] = [];
    for (let i = 0; i < n; i++) {
      const x0 = -hw + 0.2 + i * cw + 0.01;
      cushions.push(rbox(x0, -0.2, 0.36, x0 + cw - 0.02, 0.4, 0.5, 0.08, seat, { seg: 3 }));
    }
    const tufts = [];
    for (let i = 0; i < n * 2 + 1; i++) {
      const x = -hw + 0.3 + (i * (2 * hw - 0.6)) / (n * 2);
      tufts.push(tuft(x, -0.199, i % 2 ? 0.62 : 0.72, fab));
    }
    return [
      foot(-hw + 0.08, -0.34, legC), foot(hw - 0.08, -0.34, legC), foot(-hw + 0.08, 0.34, legC), foot(hw - 0.08, 0.34, legC),
      rbox(-hw, -0.42, 0.08, hw, 0.42, 0.36, 0.1, shade(fab, 0.04), {
        decals: [{ pts: [[-hw + 0.1, 0.421, 0.14], [hw - 0.1, 0.421, 0.14]], stroke: rgba(shade(fab, 0.4), 0.5), width: 1, open: true, normal: [0, 1, 0] }],
      }),
      prismY(roundRect(-hw, 0.36, hw, 0.88, 0.14, 4), -0.43, -0.2, fab, { decals: tufts }),
      ...cushions,
      rbox(-hw - 0.01, -0.2, 0.36, -hw + 0.2, 0.43, 0.62, 0.09, fab, { top: lighten(fab, 0.12) }),
      rbox(hw - 0.2, -0.2, 0.36, hw + 0.01, 0.43, 0.62, 0.09, fab, { top: lighten(fab, 0.12) }),
    ];
  };
}

export const loveseat = builtIn({
  id: 'mfr-loveseat',
  name: '雙人沙發',
  category: 'sofa',
  collectionId: SERIES_ID,
  tags: ['沙發', '客廳'],
  footprint: { w: 2, d: 1 },
  height: 0.88,
  surfaces: [surface('seat', 0.22, 0.3, 1.78, 0.9, 0.5, ['soft'])],
  variants: [
    { id: 'coral', swatch: C.coral, params: { fabric: C.coral } },
    { id: 'mint', swatch: C.mint, params: { fabric: C.mint } },
    { id: 'mustard', swatch: C.mustard, params: { fabric: C.mustard } },
    { id: 'navy', swatch: C.navy, params: { fabric: C.navy } },
  ],
  model: sofaModel(2),
});

export const armchair = builtIn({
  id: 'mfr-armchair',
  name: '單人扶手椅',
  category: 'sofa',
  collectionId: SERIES_ID,
  tags: ['沙發', '椅子'],
  footprint: { w: 1, d: 1 },
  height: 0.95,
  surfaces: [surface('seat', 0.26, 0.32, 0.74, 0.9, 0.5, ['soft'])],
  variants: [
    { id: 'mustard', swatch: C.mustard, params: { fabric: C.mustard } },
    { id: 'pink', swatch: C.pink, params: { fabric: C.pink } },
    { id: 'sky', swatch: C.sky, params: { fabric: C.sky } },
  ],
  model: (p) => {
    const fab = p.fabric ?? C.mustard;
    const legC = C.woodDark;
    return [
      foot(-0.34, -0.32, legC), foot(0.34, -0.32, legC), foot(-0.34, 0.32, legC), foot(0.34, 0.32, legC),
      rbox(-0.44, -0.42, 0.08, 0.44, 0.42, 0.36, 0.14, shade(fab, 0.04)),
      prismY(archShape(-0.44, 0.44, 0.36, 0.95, 14), -0.43, -0.2, fab, {
        decals: [tuft(0, -0.199, 0.7, fab), tuft(-0.18, -0.199, 0.6, fab), tuft(0.18, -0.199, 0.6, fab)],
      }),
      rbox(-0.25, -0.2, 0.36, 0.25, 0.4, 0.5, 0.1, lighten(fab, 0.06)),
      rbox(-0.45, -0.2, 0.36, -0.25, 0.43, 0.64, 0.1, fab, { top: lighten(fab, 0.12) }),
      rbox(0.25, -0.2, 0.36, 0.45, 0.43, 0.64, 0.1, fab, { top: lighten(fab, 0.12) }),
    ];
  },
});

function bedModel(width: number) {
  const hw = width / 2;
  return (p: Record<string, string>): Prim[] => {
    const duvet = p.duvet ?? C.pink;
    const wood = p.wood ?? C.woodLight;
    const dots: Array<{ pts: P3[]; fill: string; normal: P3 }> = [];
    for (let i = 0; i < Math.round(4 * width); i++) {
      for (let j = 0; j < 5; j++) {
        const x = -hw + 0.17 + i * 0.22 + (j % 2) * 0.11;
        if (x > hw - 0.12) continue;
        const y = 0.02 + j * 0.18;
        dots.push({ pts: circ3([x, y, 0.511], [1, 0, 0], [0, 1, 0], 0.028, 8), fill: lighten(duvet, 0.45), normal: [0, 0, 1] });
      }
    }
    return [
      ...[[-hw + 0.06, -0.86], [hw - 0.06, -0.86], [-hw + 0.06, 0.9], [hw - 0.06, 0.9]].map(([x, y]) => box(x - 0.04, y - 0.04, 0, x + 0.04, y + 0.04, 0.1, shade(wood, 0.15))),
      rbox(-hw + 0.02, -0.9, 0.1, hw - 0.02, 0.92, 0.28, 0.04, wood),
      rbox(-hw + 0.05, -0.88, 0.28, hw - 0.05, -0.34, 0.42, 0.06, C.white),
      rbox(-hw + 0.03, -0.1, 0.28, hw - 0.03, 0.9, 0.51, 0.06, duvet, { decals: dots, top: lighten(duvet, 0.12) }),
      rbox(-hw + 0.02, -0.34, 0.28, hw - 0.02, -0.1, 0.54, 0.07, C.white),
      ...(width > 1.5
        ? [rbox(-hw + 0.12, -0.84, 0.42, -0.06, -0.48, 0.57, 0.1, C.paper), rbox(0.06, -0.84, 0.42, hw - 0.12, -0.48, 0.57, 0.1, C.paper)]
        : [rbox(-0.34, -0.84, 0.42, 0.34, -0.48, 0.57, 0.1, C.paper)]),
      prismY(width > 1.5 ? roundRect(-hw, 0.06, hw, 1.05, 0.3, 6) : archShape(-0.5, 0.5, 0.06, 1.0, 16), -1.0, -0.9, wood, {
        top: lighten(wood, 0.12),
        decals: [{ pts: (width > 1.5 ? roundRect(-hw + 0.16, 0.56, hw - 0.16, 0.92, 0.16, 5) : archShape(-0.36, 0.36, 0.56, 0.88, 12)).map(([x, z]): P3 => [x, -0.895, z]), fill: lighten(wood, 0.18), stroke: rgba(shade(wood, 0.4), 0.5), width: 1 }],
      }),
      prismY(roundRect(-hw, 0.06, hw, 0.6, 0.08, 3), 0.92, 1.0, wood, { top: lighten(wood, 0.12) }),
    ];
  };
}

const bedVariants = [
  { id: 'pink', swatch: C.pink, params: { duvet: C.pink, wood: C.woodLight } },
  { id: 'sky', swatch: C.sky, params: { duvet: C.sky, wood: C.woodLight } },
  { id: 'butter', swatch: C.butter, params: { duvet: C.butter, wood: C.wood } },
  { id: 'lavender', swatch: C.lavender, params: { duvet: C.lavender, wood: '#f1e6d8' } },
];

export const bed = builtIn({
  id: 'mfr-bed',
  name: '單人床',
  category: 'bed',
  collectionId: SERIES_ID,
  tags: ['床', '臥室'],
  footprint: { w: 1, d: 2 },
  height: 1.0,
  surfaces: [surface('top', 0.06, 0.12, 0.94, 1.86, 0.52, ['soft'])],
  variants: bedVariants,
  model: bedModel(1),
});

export const doubleBed = builtIn({
  id: 'mfr-double-bed',
  name: '雙人床',
  category: 'bed',
  collectionId: SERIES_ID,
  tags: ['床', '臥室'],
  footprint: { w: 2, d: 2 },
  height: 1.05,
  surfaces: [surface('top', 0.08, 0.12, 1.92, 1.86, 0.52, ['soft'])],
  variants: bedVariants,
  model: bedModel(2),
});
