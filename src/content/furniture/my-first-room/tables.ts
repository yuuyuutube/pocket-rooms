import { ball, box, lathe, cyl, prism, rbox, rect, type P3, type Prim } from '../../../art/iso3d';
import { lighten, shade } from '../../../art/color';
import { builtIn, surface } from '../../define';
import { C, SERIES_ID } from './palette';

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
  height: 0.6,
  surfaces: [surface('top', 0.125, 0.125, 0.875, 0.875, 0.6, ['small', 'appliance', 'soft'])],
  variants: [
    { id: 'oak', swatch: C.woodLight, params: { wood: C.woodLight } },
    { id: 'white', swatch: C.white, params: { wood: '#f3ece2' } },
    { id: 'mint', swatch: C.mint, params: { wood: C.mint } },
  ],
  model: (p) => {
    const wood = p.wood ?? C.woodLight;
    const dark = shade(wood, 0.25);
    return [
      lathe(0, 0, 0, [[0, 0.28], [0.05, 0.28], [0.1, 0.16]], dark),
      cyl(0, 0, 0.1, 0.47, 0.095, wood),
      lathe(0, 0, 0.47, [[0, 0.42], [0.04, 0.46], [0.13, 0.46]], wood, { top: lighten(wood, 0.16) }),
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
  height: 0.66,
  surfaces: [surface('top', 0.06, 0.06, 1.94, 0.94, 0.66, ['small', 'appliance', 'soft'])],
  variants: [
    { id: 'oak', swatch: C.woodLight, params: { wood: C.woodLight } },
    { id: 'walnut', swatch: C.wood, params: { wood: C.wood } },
    { id: 'cream', swatch: C.cream, params: { wood: '#f1e3c8' } },
  ],
  model: (p) => {
    const wood = p.wood ?? C.woodLight;
    return [
      ...[[-0.81, -0.31], [0.81, -0.31], [-0.81, 0.31], [0.81, 0.31]].map(([x, y]) => leg(x, y, 0, 0.54, 0.13, shade(wood, 0.1), 1.12)),
      box(-0.84, -0.34, 0.43, 0.84, 0.34, 0.54, shade(wood, 0.12)),
      rbox(-0.97, -0.47, 0.54, 0.97, 0.47, 0.66, 0.12, wood, {
        top: lighten(wood, 0.16),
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
  height: 0.68,
  surfaces: [surface('top', 0.06, 0.08, 1.94, 0.92, 0.68, ['small', 'appliance', 'soft'])],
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
    const drawers = [0.1, 0.26, 0.42].map((z0) => {
      const z1 = z0 + 0.13;
      knobs.push(ball(-0.655, 0.37, (z0 + z1) / 2, 0.04, C.gold));
      return { pts: [[-0.88, 0.345, z0], [-0.43, 0.345, z0], [-0.43, 0.345, z1], [-0.88, 0.345, z1]] as P3[], fill: lighten(drawer, 0.12), tone: true };
    });
    return [
      leg(0.83, -0.32, 0, 0.56, 0.12, ped, 1.12),
      leg(0.83, 0.3, 0, 0.56, 0.12, ped, 1.12),
      box(-0.4, -0.4, 0.34, 0.83, -0.35, 0.56, shade(wood, 0.18)),
      rbox(-0.92, -0.4, 0.02, -0.4, 0.34, 0.56, 0.07, ped, { decals: drawers }),
      ...knobs,
      rbox(-0.97, -0.46, 0.56, 0.97, 0.42, 0.68, 0.1, wood, { top: lighten(wood, 0.16) }),
    ];
  },
});
