import { archShape, box, circ3, flat, lathe, ngon, prismX, prismY, rbox, tube, type Decal, type P3, type Prim } from '../../../art/iso3d';
import { lighten, rgba, shade } from '../../../art/color';
import { builtIn, surface } from '../../define';
import { C, SERIES_ID } from './palette';

/** Wall items are authored against the wall plane y = -d/2, facing +y. */

export const windowFrame = builtIn({
  id: 'mfr-window',
  joinedSurfaces: true,
  name: '窗戶',
  category: 'wall',
  collectionId: SERIES_ID,
  tags: ['壁掛', '窗'],
  footprint: { w: 1, d: 0.14 },
  height: 1.25,
  placement: 'wall',
  wallElevation: 0.8,
  variants: [
    { id: 'pink', swatch: C.pink, params: { frame: C.white, curtain: C.pink } },
    { id: 'mint', swatch: C.mint, params: { frame: C.white, curtain: C.mint } },
    { id: 'wood', swatch: C.woodLight, params: { frame: C.woodLight, curtain: C.butter } },
  ],
  model: (p) => {
    const fr = p.frame ?? C.white;
    const cu = p.curtain ?? C.pink;
    const yb = -0.07;
    const gy = -0.055;
    const sky: P3[] = [[-0.41, gy, 0.18], [0.41, gy, 0.18], [0.41, gy, 1.12], [-0.41, gy, 1.12]];
    const cloud = (cx: number, cz: number, s: number): Decal => ({ pts: circ3([cx, gy + 0.002, cz], [1, 0, 0], [0, 0, 1], 0.09 * s, 14, 0.04 * s), fill: '#ffffff' });
    const curtain = (x0: number, x1: number): Prim =>
      prismY([[x0, 0.32], [x1, 0.32], [x1, 1.2], [x0, 1.2]], -0.02, 0.06, cu, {
        // Fold bands are filled surfaces so the entire assembly can be surface sorted.
        decals: [0.25, 0.5, 0.75].map((t) => ({
          pts: [[x0 + (x1 - x0) * t, 0.061, 0.36], [x0 + (x1 - x0) * t + 0.012, 0.061, 0.36], [x0 + (x1 - x0) * t + 0.012, 0.061, 1.17], [x0 + (x1 - x0) * t, 0.061, 1.17]] as P3[],
          fill: shade(cu, 0.13), normal: [0, 1, 0] as P3,
        })),
      });
    return [
      flat(sky, '#bfe3f6', {
        outline: false,
        decals: [
          cloud(-0.18, 0.88, 1.2), cloud(-0.08, 0.92, 0.9), cloud(0.22, 0.5, 0.8),
          { pts: [[-0.36, gy + 0.003, 0.5], [-0.2, gy + 0.003, 0.9], [-0.14, gy + 0.003, 0.9], [-0.3, gy + 0.003, 0.5]], fill: rgba('#ffffff', 0.55) },
        ],
      }),
      box(-0.5, yb, 0.08, -0.42, 0.0, 1.2, fr),
      box(0.42, yb, 0.08, 0.5, 0.0, 1.2, fr),
      box(-0.42, yb, 1.12, 0.42, 0.0, 1.2, fr),
      box(-0.42, yb, 0.1, 0.42, 0.0, 0.18, fr),
      box(-0.02, yb, 0.18, 0.02, -0.02, 1.12, fr, { outline: false }),
      box(-0.42, yb, 0.63, 0.42, -0.02, 0.67, fr, { outline: false }),
      rbox(-0.52, yb, 0.0, 0.52, 0.07, 0.1, 0.02, lighten(fr, 0.0), { top: lighten(fr, 0.2) }),
      curtain(-0.5, -0.34),
      curtain(0.34, 0.5),
      // Brackets bridge the frame and the rod; cloth overlaps the rod's underside.
      box(-0.48, -0.01, 1.14, -0.43, 0.065, 1.21, C.woodDark),
      box(0.43, -0.01, 1.14, 0.48, 0.065, 1.21, C.woodDark),
      rbox(-0.54, 0.035, 1.18, 0.54, 0.09, 1.25, 0.025, C.woodDark),
    ];
  },
});

export const wallClock = builtIn({
  id: 'mfr-wall-clock',
  name: '掛鐘',
  category: 'wall',
  collectionId: SERIES_ID,
  tags: ['壁掛', '時鐘'],
  footprint: { w: 0.5, d: 0.1 },
  height: 0.5,
  placement: 'wall',
  wallElevation: 2.1,
  variants: [
    { id: 'wood', swatch: C.wood, params: { rim: C.wood } },
    { id: 'mint', swatch: C.mint, params: { rim: C.teal } },
    { id: 'pink', swatch: C.pink, params: { rim: C.rose } },
  ],
  model: (p) => {
    const rim = p.rim ?? C.wood;
    const yf = 0.0505;
    const cz = 0.25;
    const ticks: Decal[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ticks.push({
        pts: circ3([Math.cos(a) * 0.14, yf + 0.002, cz + Math.sin(a) * 0.14], [1, 0, 0], [0, 0, 1], i % 3 ? 0.008 : 0.015, 6),
        fill: C.ink,
      });
    }
    return [
      prismY(ngon(0, cz, 0.23, 24), -0.05, 0.05, rim, {
        decals: [
          { pts: circ3([0, yf, cz], [1, 0, 0], [0, 0, 1], 0.18, 28), fill: '#fffaf0', stroke: shade(rim, 0.45), width: 1.4 },
          ...ticks,
          { pts: [[0, yf + 0.003, cz], [-0.03, yf + 0.003, cz + 0.11]], stroke: C.ink, width: 2, open: true, normal: [0, 1, 0] },
          { pts: [[0, yf + 0.003, cz], [0.08, yf + 0.003, cz - 0.04]], stroke: C.ink, width: 2, open: true, normal: [0, 1, 0] },
          { pts: [[0, yf + 0.004, cz], [0.02, yf + 0.004, cz - 0.13]], stroke: C.red, width: 1, open: true, normal: [0, 1, 0] },
          { pts: circ3([0, yf + 0.005, cz], [1, 0, 0], [0, 0, 1], 0.016, 8), fill: C.red },
        ],
      }),
    ];
  },
});

export const painting = builtIn({
  id: 'mfr-painting',
  name: '掛畫',
  category: 'wall',
  collectionId: SERIES_ID,
  tags: ['壁掛', '畫'],
  footprint: { w: 1, d: 0.08 },
  height: 0.72,
  placement: 'wall',
  wallElevation: 1.35,
  variants: [
    { id: 'meadow', swatch: C.leaf, params: { frame: C.gold, sky: '#cfe7f5', hill: C.leafLight, hill2: C.leaf, sun: C.butter } },
    { id: 'sunset', swatch: C.coral, params: { frame: C.wood, sky: '#fbd3b8', hill: '#e9a0a8', hill2: '#c47d9a', sun: '#fff1b0' } },
    { id: 'night', swatch: C.navy, params: { frame: C.woodDark, sky: '#5a6fa8', hill: '#7a8cc4', hill2: '#4a5a8c', sun: '#fff4c8' } },
  ],
  model: (p) => {
    const fr = p.frame ?? C.gold;
    const yf = 0.041;
    const x0 = -0.38, x1 = 0.38, z0 = 0.08, z1 = 0.64;
    const hill = (pts: Array<[number, number]>, col: string): Decal => ({ pts: pts.map(([x, z]): P3 => [x, yf + 0.002, z]), fill: col });
    const curve = (zBase: number, amp: number, phase: number): Array<[number, number]> => {
      const out: Array<[number, number]> = [[x1, z0], [x0, z0]];
      for (let i = 0; i <= 12; i++) {
        const x = x0 + ((x1 - x0) * i) / 12;
        out.push([x, zBase + Math.sin(i / 12 * Math.PI * 1.4 + phase) * amp]);
      }
      return out;
    };
    return [
      box(-0.47, -0.04, 0, 0.47, 0.04, 0.72, fr, {
        top: lighten(fr, 0.15),
        decals: [
          { pts: [[x0, yf, z0], [x1, yf, z0], [x1, yf, z1], [x0, yf, z1]], fill: p.sky ?? '#cfe7f5' },
          { pts: circ3([0.2, yf + 0.001, 0.48], [1, 0, 0], [0, 0, 1], 0.07, 18), fill: p.sun ?? C.butter },
          hill(curve(0.3, 0.08, 0.2), p.hill ?? C.leafLight),
          hill(curve(0.2, 0.07, 2.2), p.hill2 ?? C.leaf),
          { pts: [[x0, yf + 0.003, z0], [x1, yf + 0.003, z0], [x1, yf + 0.003, z1], [x0, yf + 0.003, z1]], fill: 'none', stroke: rgba(shade(fr, 0.5), 0.7), width: 1.2 },
          { pts: [[-0.44, yf, 0.03], [0.44, yf, 0.03], [0.44, yf, 0.69], [-0.44, yf, 0.69]], fill: 'none', stroke: rgba(lighten(fr, 0.4), 0.7), width: 1 },
        ],
      }),
    ];
  },
});

export const wallShelf = builtIn({
  id: 'mfr-wall-shelf',
  name: '壁掛層架',
  category: 'wall',
  collectionId: SERIES_ID,
  tags: ['壁掛', '收納'],
  footprint: { w: 1, d: 0.42 },
  height: 0.3,
  placement: 'wall',
  wallElevation: 1.35,
  surfaces: [surface('top', 0.02, 0.0, 0.98, 0.42, 0.3, ['small'])],
  variants: [
    { id: 'oak', swatch: C.woodLight, params: { wood: C.woodLight, bracket: C.white } },
    { id: 'walnut', swatch: C.wood, params: { wood: C.wood, bracket: C.ink } },
    { id: 'mint', swatch: C.mint, params: { wood: C.mint, bracket: C.white } },
  ],
  model: (p) => {
    const wood = p.wood ?? C.woodLight;
    const br = p.bracket ?? C.white;
    const bracket = (x: number): Prim => prismX([[-0.21, 0.24], [0.08, 0.24], [-0.21, 0.02]], x - 0.025, x + 0.025, br);
    return [bracket(-0.32), bracket(0.32), rbox(-0.5, -0.21, 0.24, 0.5, 0.21, 0.3, 0.02, wood, { top: lighten(wood, 0.16) })];
  },
});

export const wallLamp = builtIn({
  id: 'mfr-wall-lamp',
  name: '小型壁燈',
  category: 'wall',
  collectionId: SERIES_ID,
  tags: ['壁掛', '燈具'],
  footprint: { w: 0.5, d: 0.32 },
  height: 0.55,
  placement: 'wall',
  wallElevation: 1.55,
  variants: [
    { id: 'butter', swatch: C.butter, params: { shade: '#ffe9a8', metal: C.gold } },
    { id: 'pink', swatch: C.pink, params: { shade: '#ffd5de', metal: C.gold } },
    { id: 'mint', swatch: C.mint, params: { shade: '#d4f0e4', metal: C.silver } },
  ],
  model: (p) => {
    const sh = p.shade ?? '#ffe9a8';
    const metal = p.metal ?? C.gold;
    return [
      prismY(archShape(-0.07, 0.07, 0.06, 0.42, 8), -0.16, -0.13, metal),
      tube([[0, -0.13, 0.2], [0, -0.04, 0.22], [0, 0.02, 0.3]], metal, 2.4),
      lathe(0, 0.02, 0.24, [[0, 0.13], [0.2, 0.07]], sh, {
        top: lighten(sh, 0.2),
        bands: [{ z0: 0, z1: 0.025, color: metal }],
      }),
    ];
  },
});

/** Placeholder for definitions missing from the catalog (keeps rooms intact). */
export function missingModel(): Prim[] {
  return [
    rbox(-0.32, -0.32, 0, 0.32, 0.32, 0.5, 0.04, '#d8c3a5', {
      decals: [
        { pts: [[-0.1, 0.321, 0.36], [0.1, 0.321, 0.36], [0.1, 0.321, 0.14], [-0.1, 0.321, 0.14]], fill: 'none', stroke: '#8a6a4a', width: 1.4 },
        { pts: [[0.321, -0.1, 0.36], [0.321, 0.1, 0.36]], stroke: '#8a6a4a', width: 1.4, open: true, normal: [1, 0, 0] },
      ],
    }),
    box(-0.33, -0.05, 0.5, 0.33, 0.05, 0.52, '#c9a77d', { outline: false }),
  ];
}

