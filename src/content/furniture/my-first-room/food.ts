import { ball, box, lathe, tube, type Prim } from '../../../art/iso3d';
import { lighten, shade } from '../../../art/color';
import { builtIn } from '../../define';
import { C, SERIES_ID } from './palette';

const plate = (r = 0.17, color: string = C.white): Prim =>
  lathe(0, 0, 0, [[0, r * 0.62], [0.015, r * 0.95], [0.028, r]], color, { top: lighten(color, 0.3) });

export const coffeeCup = builtIn({
  id: 'mfr-coffee-cup',
  name: '咖啡杯',
  category: 'food',
  collectionId: SERIES_ID,
  tags: ['飲料', '咖啡'],
  footprint: { w: 0.375, d: 0.375 },
  height: 0.27,
  artScale: 1.35,
  stackTags: ['small'],
  variants: [
    { id: 'white', swatch: C.white, params: { cup: C.white, stripe: C.coral } },
    { id: 'pink', swatch: C.pink, params: { cup: C.pink, stripe: C.white } },
    { id: 'mint', swatch: C.mint, params: { cup: C.mint, stripe: C.white } },
  ],
  model: (p) => {
    const cup = p.cup ?? C.white;
    const stripe = p.stripe ?? C.coral;
    return [
      plate(0.16, cup),
      lathe(0, 0, 0.028, [[0, 0.075], [0.05, 0.1], [0.12, 0.115], [0.13, 0.118]], cup, {
        open: true,
        inner: '#f3e7d6',
        liquid: { color: C.coffee, depth: 0.025 },
        bands: [{ z0: 0.085, z1: 0.1, color: stripe }],
      }),
      tube([[0.112, 0, 0.13], [0.165, 0, 0.125], [0.17, 0, 0.085], [0.105, 0, 0.065]], cup, 2.6),
    ];
  },
});

export const strawberryCake = builtIn({
  id: 'mfr-strawberry-cake',
  name: '草莓蛋糕',
  category: 'food',
  collectionId: SERIES_ID,
  tags: ['甜點', '蛋糕'],
  footprint: { w: 0.375, d: 0.375 },
  height: 0.351,
  artScale: 1.35,
  stackTags: ['small'],
  variants: [{ id: 'classic', swatch: C.red, params: {} }],
  model: () => {
    const prims: Prim[] = [
      plate(0.18),
      lathe(0, 0, 0.028, [[0, 0.145], [0.16, 0.145]], '#fffaf2', {
        top: '#fffdf8',
        bands: [
          { z0: 0.012, z1: 0.06, color: '#f6d58e' },
          { z0: 0.072, z1: 0.082, color: C.red },
          { z0: 0.082, z1: 0.125, color: '#f6d58e' },
        ],
      }),
    ];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const x = Math.cos(a) * 0.1;
      const y = Math.sin(a) * 0.1;
      prims.push(ball(x, y, 0.205, 0.03, '#ffffff'));
      const a2 = a + Math.PI / 6;
      prims.push(ball(Math.cos(a2) * 0.1, Math.sin(a2) * 0.1, 0.212, 0.032, C.red));
    }
    prims.push(ball(0, 0, 0.215, 0.042, C.red));
    return prims;
  },
});

export const pudding = builtIn({
  id: 'mfr-pudding',
  name: '布丁',
  category: 'food',
  collectionId: SERIES_ID,
  tags: ['甜點'],
  footprint: { w: 0.375, d: 0.375 },
  height: 0.405,
  artScale: 1.35,
  stackTags: ['small'],
  variants: [
    { id: 'custard', swatch: '#ffd56b', params: { body: '#ffd56b' } },
    { id: 'matcha', swatch: '#a9cf7a', params: { body: '#b7d98a' } },
  ],
  model: (p) => {
    const body = p.body ?? '#ffd56b';
    return [
      plate(0.17),
      lathe(0, 0, 0.028, [[0, 0.125], [0.12, 0.1], [0.15, 0.085]], body, {
        top: '#a2552b',
        bands: [{ z0: 0.118, z1: 0.15, color: '#b8662f' }],
      }),
      ball(0, 0, 0.205, 0.045, '#fffdf6'),
      ball(0.01, 0.015, 0.25, 0.026, C.red),
      tube([[0.01, 0.015, 0.27], [0.025, 0.0, 0.31]], '#5b8a3c', 1.4, { outline: false }),
    ];
  },
});

export const kettle = builtIn({
  id: 'mfr-kettle',
  name: '水壺',
  category: 'food',
  collectionId: SERIES_ID,
  tags: ['廚房', '琺瑯'],
  footprint: { w: 0.375, d: 0.375 },
  height: 0.486,
  artScale: 1.35,
  stackTags: ['small'],
  variants: [
    { id: 'mint', swatch: C.mint, params: { body: C.mint } },
    { id: 'red', swatch: C.red, params: { body: C.red } },
    { id: 'butter', swatch: C.butter, params: { body: C.butter } },
  ],
  model: (p) => {
    const body = p.body ?? C.mint;
    return [
      box(0.1, -0.025, 0.05, 0.12, 0.025, 0.12, body, { outline: false, layer: -1 }),
      lathe(0, 0, 0, [[0, 0.12], [0.04, 0.15], [0.13, 0.15], [0.19, 0.1], [0.21, 0.07]], body, {
        top: lighten(body, 0.3),
        bands: [{ z0: 0.0, z1: 0.025, color: shade(body, 0.35) }],
      }),
      ball(0, 0, 0.235, 0.03, shade(body, 0.45)),
      tube([[0.12, 0, 0.08], [0.18, 0, 0.13], [0.21, 0, 0.19]], body, 4.5),
      tube([[-0.09, 0, 0.19], [-0.06, 0, 0.3], [0.06, 0, 0.3], [0.09, 0, 0.19]], C.woodLight, 2.6, { layer: 1 }),
    ];
  },
});
