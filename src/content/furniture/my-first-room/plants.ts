import { ball, cyl, lathe, leaf, tube, type P3, type Prim } from '../../../art/iso3d';
import { shade } from '../../../art/color';
import { builtIn } from '../../define';
import { C, SERIES_ID, rng } from './palette';

function leafRing(cz: number, count: number, len: number, wid: number, tilt: number, seed: number, colors: string[], spread = 0.05): Prim[] {
  const r = rng(seed);
  const out: Prim[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + r() * 0.6;
    const t = tilt + (r() - 0.5) * 0.35;
    const dir: P3 = [Math.cos(a) * Math.cos(t), Math.sin(a) * Math.cos(t), Math.sin(t)];
    const side: P3 = [-Math.sin(a), Math.cos(a), 0];
    const b: P3 = [Math.cos(a) * spread, Math.sin(a) * spread, cz + r() * 0.04];
    out.push(leaf(b, dir, side, len * (0.85 + r() * 0.3), wid, colors[i % colors.length]));
  }
  return out;
}

export const bigPlant = builtIn({
  id: 'mfr-big-plant',
  name: '大型盆栽',
  category: 'plant',
  collectionId: SERIES_ID,
  tags: ['植物', '綠色'],
  footprint: { w: 1, d: 1 },
  height: 1.55,
  variants: [
    { id: 'terracotta', swatch: C.terracotta, params: { pot: C.terracotta } },
    { id: 'white', swatch: C.white, params: { pot: '#f4efe6' } },
    { id: 'navy', swatch: C.navy, params: { pot: C.navy } },
  ],
  model: (p) => {
    const pot = p.pot ?? C.terracotta;
    const greens = [C.leaf, C.leafDark, C.leafLight];
    return [
      lathe(0, 0, 0, [[0, 0.2], [0.34, 0.26], [0.36, 0.29], [0.44, 0.29]], pot, {
        open: true,
        inner: '#5b3b2a',
        bands: [{ z0: 0.36, z1: 0.44, color: shade(pot, 0.08) }],
      }),
      cyl(0, 0, 0.4, 0.95, 0.03, '#8a6043', { noTop: true }),
      ...leafRing(0.45, 7, 0.55, 0.15, 0.35, 7, greens, 0.08),
      ...leafRing(0.9, 6, 0.5, 0.14, 0.7, 11, greens.slice().reverse(), 0.03),
    ];
  },
});

export const smallPlant = builtIn({
  id: 'mfr-small-plant',
  name: '小型盆栽',
  category: 'plant',
  collectionId: SERIES_ID,
  tags: ['植物', '仙人掌'],
  footprint: { w: 0.375, d: 0.375 },
  height: 0.567,
  artScale: 1.35,
  stackTags: ['small'],
  variants: [
    { id: 'pink', swatch: C.pink, params: { pot: C.pink, flower: C.butter } },
    { id: 'white', swatch: C.white, params: { pot: '#f4efe6', flower: C.rose } },
    { id: 'sky', swatch: C.sky, params: { pot: C.sky, flower: C.coral } },
  ],
  model: (p) => {
    const pot = p.pot ?? C.pink;
    const flower = p.flower ?? C.butter;
    return [
      lathe(0, 0, 0, [[0, 0.1], [0.14, 0.13], [0.15, 0.15], [0.19, 0.15]], pot, { open: true, inner: '#5b3b2a' }),
      lathe(0, 0, 0.15, [[0, 0.1], [0.06, 0.125], [0.14, 0.12], [0.2, 0.08], [0.23, 0.0]], C.leaf, {
        noTop: true,
        decals: [-0.6, 0, 0.6].map((a) => ({
          pts: [0.02, 0.08, 0.14, 0.19].map((z): P3 => {
            const rr = [0.12, 0.125, 0.115, 0.08][[0.02, 0.08, 0.14, 0.19].indexOf(z)];
            return [Math.cos(a + Math.PI / 4) * rr * 1.01, Math.sin(a + Math.PI / 4) * rr * 1.01, 0.15 + z];
          }),
          stroke: C.leafDark,
          width: 1,
          open: true,
          normal: [Math.cos(a + Math.PI / 4), Math.sin(a + Math.PI / 4), 0] as P3,
        })),
      }),
      ball(0.0, 0.01, 0.39, 0.045, flower),
      ...[0, 1, 2, 3, 4].map((i) => {
        const a = (i / 5) * Math.PI * 2;
        return ball(Math.cos(a) * 0.035, Math.sin(a) * 0.035 + 0.01, 0.38, 0.03, flower, { outline: true, layer: -1 });
      }),
    ];
  },
});

export const vase = builtIn({
  id: 'mfr-vase',
  name: '花瓶',
  category: 'plant',
  collectionId: SERIES_ID,
  tags: ['花', '小物'],
  footprint: { w: 0.375, d: 0.375 },
  height: 0.837,
  artScale: 1.35,
  stackTags: ['small'],
  variants: [
    { id: 'sky', swatch: C.sky, params: { vase: C.sky, flower: C.pink } },
    { id: 'cream', swatch: C.cream, params: { vase: C.cream, flower: C.butter } },
    { id: 'rose', swatch: C.rose, params: { vase: C.rose, flower: C.white } },
  ],
  model: (p) => {
    const v = p.vase ?? C.sky;
    const fl = p.flower ?? C.pink;
    const heads: Array<[number, number, number]> = [[0, 0, 0.56], [-0.07, 0.05, 0.5], [0.07, -0.03, 0.52], [0.04, 0.07, 0.47]];
    const prims: Prim[] = [
      lathe(0, 0, 0, [[0, 0.07], [0.06, 0.13], [0.14, 0.12], [0.2, 0.05], [0.25, 0.055], [0.27, 0.07]], v, {
        open: true,
        bands: [{ z0: 0.1, z1: 0.125, color: C.white }],
      }),
    ];
    heads.forEach(([x, y, z], i) => {
      prims.push(tube([[0, 0, 0.24], [x * 0.6, y * 0.6, z - 0.12], [x, y, z - 0.03]], C.leafDark, 1.6, { outline: false }));
      prims.push(lathe(x, y, z - 0.05, [[0, 0.02], [0.03, 0.05], [0.07, 0.055]], i % 2 ? fl : shade(fl, -0.0), { open: true, inner: shade(fl, 0.25) }));
    });
    prims.push(leaf([0, 0, 0.26], [0.6, 0.5, 0.6], [-0.6, 0.6, 0], 0.18, 0.04, C.leaf));
    prims.push(leaf([0, 0, 0.26], [-0.6, -0.2, 0.75], [0.3, -0.9, 0], 0.16, 0.035, C.leaf));
    return prims;
  },
});
