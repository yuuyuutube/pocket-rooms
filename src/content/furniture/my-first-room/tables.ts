import { ball, box, circ3, lathe, cyl, prism, rbox, rect, type P3, type Prim } from '../../../art/iso3d';
import { lighten, rgba, shade } from '../../../art/color';
import { builtIn, surface } from '../../define';
import { C, SERIES_ID } from './palette';

const grain = (x0: number, x1: number, y: number, z: number, amp = 0.012): P3[] => {
  const pts: P3[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push([x0 + (x1 - x0) * t, y + Math.sin(t * 7 + y * 13) * amp, z]);
  }
  return pts;
};

/** Tapered leg: wider at the top. */
export function leg(x: number, y: number, z0: number, z1: number, s: number, color: string, taper = 1.35): Prim {
  return prism(rect(x - s / 2, y - s / 2, x + s / 2, y + s / 2), z0, z1, color, { taper });
}

export const roundTable = builtIn({
  id: 'mfr-round-table',
  name: '小圓桌',
  category: 'table',
  collectionId: SERIES_ID,
  tags: ['桌子', '木製'],
  footprint: { w: 1, d: 1 },
  height: 0.62,
  surfaces: [surface('top', 0.125, 0.125, 0.875, 0.875, 0.62, ['small', 'appliance', 'soft'])],
  variants: [
    { id: 'oak', swatch: C.woodLight, params: { wood: C.woodLight } },
    { id: 'white', swatch: C.white, params: { wood: '#f3ece2' } },
    { id: 'mint', swatch: C.mint, params: { wood: C.mint } },
  ],
  model: (p) => {
    const wood = p.wood ?? C.woodLight;
    const dark = shade(wood, 0.25);
    return [
      lathe(0, 0, 0, [[0, 0.25], [0.03, 0.25], [0.07, 0.14], [0.09, 0.09]], dark),
      cyl(0, 0, 0.09, 0.52, 0.055, wood),
      lathe(0, 0, 0.52, [[0, 0.4], [0.03, 0.44], [0.1, 0.44]], wood, {
        top: lighten(wood, 0.2),
        decals: [
          { pts: circ3([0, 0, 0.621], [1, 0, 0], [0, 1, 0], 0.36, 32), stroke: rgba(shade(wood, 0.3), 0.35), width: 1.2, normal: [0, 0, 1] },
        ],
      }),
    ];
  },
});

export const longTable = builtIn({
  id: 'mfr-long-table',
  name: '木製長桌',
  category: 'table',
  collectionId: SERIES_ID,
  tags: ['桌子', '餐桌', '木製'],
  footprint: { w: 2, d: 1 },
  height: 0.74,
  surfaces: [surface('top', 0.06, 0.06, 1.94, 0.94, 0.74, ['small', 'appliance', 'soft'])],
  variants: [
    { id: 'oak', swatch: C.woodLight, params: { wood: C.woodLight } },
    { id: 'walnut', swatch: C.wood, params: { wood: C.wood } },
    { id: 'cream', swatch: C.cream, params: { wood: '#f1e3c8' } },
  ],
  model: (p) => {
    const wood = p.wood ?? C.woodLight;
    const g = rgba(shade(wood, 0.35), 0.28);
    return [
      ...[[-0.84, -0.34], [0.84, -0.34], [-0.84, 0.34], [0.84, 0.34]].map(([x, y]) => leg(x, y, 0, 0.6, 0.085, shade(wood, 0.12))),
      box(-0.86, -0.36, 0.6, 0.86, 0.36, 0.67, shade(wood, 0.15)),
      rbox(-0.97, -0.47, 0.67, 0.97, 0.47, 0.74, 0.05, wood, {
        top: lighten(wood, 0.16),
        decals: [-0.28, 0.02, 0.27].map((y) => ({ pts: grain(-0.85, 0.85, y, 0.741), stroke: g, width: 1, open: true, normal: [0, 0, 1] as P3 })),
      }),
    ];
  },
});

export const desk = builtIn({
  id: 'mfr-desk',
  name: '書桌',
  category: 'table',
  collectionId: SERIES_ID,
  tags: ['桌子', '書房'],
  footprint: { w: 2, d: 1 },
  height: 0.76,
  surfaces: [surface('top', 0.06, 0.08, 1.94, 0.92, 0.76, ['small', 'appliance', 'soft'])],
  variants: [
    { id: 'walnut', swatch: C.wood, params: { wood: C.wood, drawer: C.woodLight } },
    { id: 'white', swatch: '#f3ece2', params: { wood: '#f3ece2', drawer: C.sky } },
    { id: 'pink', swatch: C.pink, params: { wood: '#f8e6e4', drawer: C.pink } },
  ],
  model: (p) => {
    const wood = p.wood ?? C.wood;
    const drawer = p.drawer ?? C.woodLight;
    const ped = shade(wood, 0.06);
    const knobs: Prim[] = [];
    const drawers = [0.1, 0.32, 0.52].map((z0, i) => {
      const z1 = z0 + (i === 2 ? 0.14 : 0.18);
      knobs.push(ball(-0.655, 0.37, (z0 + z1) / 2, 0.03, C.gold));
      return { pts: [[-0.88, 0.345, z0], [-0.43, 0.345, z0], [-0.43, 0.345, z1], [-0.88, 0.345, z1]] as P3[], fill: drawer, tone: true, stroke: rgba(shade(drawer, 0.5), 0.6), width: 1 };
    });
    return [
      leg(0.86, -0.36, 0, 0.7, 0.07, ped, 1.2),
      leg(0.86, 0.3, 0, 0.7, 0.07, ped, 1.2),
      box(-0.4, -0.4, 0.34, 0.83, -0.35, 0.7, shade(wood, 0.18)),
      rbox(-0.92, -0.4, 0.02, -0.4, 0.34, 0.7, 0.02, ped, { decals: drawers }),
      ...knobs,
      rbox(-0.97, -0.46, 0.7, 0.97, 0.42, 0.76, 0.03, wood, { top: lighten(wood, 0.18) }),
    ];
  },
});
