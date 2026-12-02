import { ball, box, circ3, cyl, frontRect, lathe, rbox, roundRect, topRect, tube, type Decal, type P3 } from '../../../art/iso3d';
import { lighten, rgba, shade } from '../../../art/color';
import { builtIn } from '../../define';
import { C, SERIES_ID } from './palette';

export const floorLamp = builtIn({
  id: 'mfr-floor-lamp',
  name: '立燈',
  category: 'light',
  collectionId: SERIES_ID,
  tags: ['燈具'],
  footprint: { w: 0.5, d: 0.5 },
  height: 1.7,
  variants: [
    { id: 'cream', swatch: C.cream, params: { shade: '#fff1cf', trim: C.coral } },
    { id: 'mint', swatch: C.mint, params: { shade: '#d9f2e8', trim: C.teal } },
    { id: 'pink', swatch: C.pink, params: { shade: '#ffe0e6', trim: C.rose } },
  ],
  model: (p) => {
    const sh = p.shade ?? '#fff1cf';
    const trim = p.trim ?? C.coral;
    return [
      lathe(0, 0, 0, [[0, 0.18], [0.03, 0.18], [0.06, 0.11], [0.07, 0.05]], C.woodDark),
      cyl(0, 0, 0.07, 1.3, 0.022, C.woodLight, { noTop: true }),
      lathe(0, 0, 1.22, [[0, 0.24], [0.4, 0.14]], sh, {
        top: lighten(sh, 0.2),
        bands: [{ z0: 0.0, z1: 0.05, color: trim }, { z0: 0.35, z1: 0.4, color: trim }],
      }),
    ];
  },
});

export const deskLamp = builtIn({
  id: 'mfr-desk-lamp',
  name: '桌燈',
  category: 'light',
  collectionId: SERIES_ID,
  tags: ['燈具', '小物'],
  footprint: { w: 0.375, d: 0.375 },
  height: 0.5,
  stackTags: ['small'],
  variants: [
    { id: 'butter', swatch: C.butter, params: { shade: C.butter } },
    { id: 'pink', swatch: C.pink, params: { shade: C.pink } },
    { id: 'mint', swatch: C.mint, params: { shade: C.mint } },
  ],
  model: (p) => {
    const s = p.shade ?? C.butter;
    return [
      lathe(0, 0, 0, [[0, 0.13], [0.025, 0.13], [0.05, 0.07]], C.cream),
      cyl(0, 0, 0.05, 0.28, 0.025, C.cream, { noTop: true }),
      lathe(0, 0, 0.25, [[0, 0.17], [0.03, 0.17], [0.1, 0.15], [0.17, 0.1], [0.21, 0.04], [0.22, 0.0]], s, {
        noTop: true,
        decals: [0, 1, 2, 3, 4, 5].map((i) => {
          const a = (i / 6) * Math.PI * 2;
          return {
            pts: circ3([Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0.25 + 0.15], [-Math.sin(a), Math.cos(a), 0], [0, 0, 1], 0.022, 8),
            fill: C.white,
            normal: [Math.cos(a), Math.sin(a), 0.6] as P3,
          };
        }),
      }),
    ];
  },
});

export const retroTv = builtIn({
  id: 'mfr-retro-tv',
  name: '電視',
  category: 'appliance',
  collectionId: SERIES_ID,
  tags: ['電器', '復古'],
  footprint: { w: 0.75, d: 0.5 },
  height: 0.85,
  stackTags: ['appliance'],
  variants: [
    { id: 'cream', swatch: C.cream, params: { body: '#f3e2c4' } },
    { id: 'mint', swatch: C.mint, params: { body: C.mint } },
    { id: 'red', swatch: C.coral, params: { body: C.coral } },
  ],
  model: (p) => {
    const body = p.body ?? '#f3e2c4';
    const yf = 0.231;
    const screen: P3[] = roundRect(-0.31, 0.12, 0.13, 0.48, 0.07, 3).map(([x, z]): P3 => [x, yf, z]);
    const glare: P3[] = [[-0.26, yf + 0.001, 0.4], [-0.2, yf + 0.001, 0.45], [-0.08, yf + 0.001, 0.45], [-0.26, yf + 0.001, 0.26]];
    const grill: Decal[] = [0.21, 0.24, 0.27, 0.3].map((z) => ({ pts: [[0.18, yf, z], [0.3, yf, z]] as P3[], stroke: rgba(shade(body, 0.55), 0.7), width: 1, open: true, normal: [0, 1, 0] as P3 }));
    return [
      ...[[-0.25, -0.15], [0.25, -0.15], [-0.25, 0.15], [0.25, 0.15]].map(([x, y]) => box(x - 0.025, y - 0.025, 0, x + 0.025, y + 0.025, 0.06, C.woodDark)),
      rbox(-0.36, -0.22, 0.06, 0.36, 0.23, 0.54, 0.07, body, {
        top: lighten(body, 0.12),
        decals: [
          { pts: screen, fill: C.screen, stroke: shade(body, 0.6), width: 1.6 },
          { pts: glare, fill: rgba('#ffffff', 0.35) },
          ...grill,
        ],
      }),
      ball(0.24, 0.25, 0.42, 0.032, C.woodDark),
      ball(0.24, 0.25, 0.34, 0.025, C.woodDark),
      tube([[-0.04, -0.02, 0.54], [-0.2, -0.06, 0.82]], C.silver, 1.6),
      tube([[0.04, -0.02, 0.54], [0.18, 0.0, 0.84]], C.silver, 1.6),
      ball(-0.2, -0.06, 0.83, 0.02, C.red),
      ball(0.18, 0.0, 0.85, 0.02, C.red),
      lathe(0, -0.02, 0.54, [[0, 0.05], [0.03, 0.03]], shade(body, 0.2)),
    ];
  },
});

export const radio = builtIn({
  id: 'mfr-radio',
  name: '復古音響',
  category: 'appliance',
  collectionId: SERIES_ID,
  tags: ['電器', '音樂', '復古'],
  footprint: { w: 0.75, d: 0.375 },
  height: 0.48,
  stackTags: ['appliance', 'small'],
  variants: [
    { id: 'red', swatch: C.red, params: { body: C.red } },
    { id: 'sky', swatch: C.sky, params: { body: C.sky } },
    { id: 'ink', swatch: C.ink, params: { body: '#5d5875' } },
  ],
  model: (p) => {
    const body = p.body ?? C.red;
    const yf = 0.141;
    const speaker = (x: number): Decal[] => [
      { pts: circ3([x, yf, 0.16], [1, 0, 0], [0, 0, 1], 0.11, 20), fill: '#47405a', stroke: shade(body, 0.6), width: 1.2 },
      { pts: circ3([x, yf + 0.001, 0.16], [1, 0, 0], [0, 0, 1], 0.075, 18), fill: '#6c6488' },
      { pts: circ3([x, yf + 0.002, 0.16], [1, 0, 0], [0, 0, 1], 0.03, 12), fill: C.silver },
    ];
    return [
      rbox(-0.36, -0.14, 0.02, 0.36, 0.14, 0.32, 0.05, body, {
        top: lighten(body, 0.12),
        decals: [
          ...speaker(-0.21),
          ...speaker(0.21),
          { pts: frontRect(-0.07, 0.1, 0.07, 0.24, yf), fill: '#3f3a52', stroke: shade(body, 0.6), width: 1 },
          { pts: frontRect(-0.05, 0.13, 0.05, 0.2, yf + 0.001), fill: '#c9d7e8' },
          { pts: topRect(-0.3, -0.06, 0.3, 0.02, 0.321), fill: C.silver, stroke: rgba(shade(body, 0.5), 0.6), width: 1 },
        ],
      }),
      ...[-0.18, -0.1, -0.02].map((x) => box(x, 0.04, 0.32, x + 0.05, 0.1, 0.35, C.ink)),
      box(-0.33, -0.12, 0.0, -0.28, -0.07, 0.02, C.ink),
      tube([[-0.28, 0, 0.32], [-0.25, 0, 0.45], [0.25, 0, 0.45], [0.28, 0, 0.32]], C.silver, 2.4),
    ];
  },
});

export const rug = builtIn({
  id: 'mfr-rug',
  name: '地毯',
  category: 'rug',
  collectionId: SERIES_ID,
  tags: ['地毯', '布'],
  footprint: { w: 3, d: 2 },
  height: 0.03,
  placement: 'rug',
  variants: [
    { id: 'rose', swatch: C.pink, params: { base: '#f6c7c8', trim: C.rose, dot: C.cream } },
    { id: 'mint', swatch: C.mint, params: { base: '#cdebdd', trim: C.teal, dot: C.white } },
    { id: 'butter', swatch: C.butter, params: { base: '#fbe4a8', trim: C.mustard, dot: C.coral } },
    { id: 'sky', swatch: C.sky, params: { base: '#cfe2f3', trim: C.navy, dot: C.white } },
  ],
  model: (p) => {
    const base = p.base ?? '#f6c7c8';
    const trim = p.trim ?? C.rose;
    const dot = p.dot ?? C.cream;
    const z = 0.031;
    const ring = (inset: number): P3[] => roundRect(-1.42 + inset, -0.94 + inset, 1.42 - inset, 0.94 - inset, 0.3, 5).map(([x, y]): P3 => [x, y, z]);
    const decals: Decal[] = [
      { pts: ring(0.1), fill: 'none', stroke: trim, width: 2.2, normal: [0, 0, 1] },
      { pts: ring(0.18), fill: 'none', stroke: rgba(trim, 0.5), width: 1, normal: [0, 0, 1] },
    ];
    for (let i = -3; i <= 3; i++) {
      for (let j = -1; j <= 1; j++) {
        const x = i * 0.34 + (j % 2 ? 0.17 : 0);
        const y = j * 0.42;
        if (Math.abs(x) > 1.05) continue;
        decals.push({ pts: [[x, y - 0.07, z], [x + 0.07, y, z], [x, y + 0.07, z], [x - 0.07, y, z]], fill: (i + j) % 2 ? dot : rgba(trim, 0.7), normal: [0, 0, 1] });
      }
    }
    for (let k = -8; k <= 8; k++) {
      const y = k * 0.1;
      decals.push({ pts: [[1.42, y, 0.005], [1.5, y, 0.005]], stroke: shade(base, 0.15), width: 1.4, open: true, normal: [0, 0, 1] });
      decals.push({ pts: [[-1.42, y, 0.005], [-1.5, y, 0.005]], stroke: shade(base, 0.15), width: 1.4, open: true, normal: [0, 0, 1] });
    }
    return [rbox(-1.42, -0.94, 0, 1.42, 0.94, 0.03, 0.3, base, { seg: 5, top: base, decals })];
  },
});

export const trashCan = builtIn({
  id: 'mfr-trash-can',
  name: '小型垃圾桶',
  category: 'small',
  collectionId: SERIES_ID,
  tags: ['生活'],
  footprint: { w: 0.5, d: 0.5 },
  height: 0.42,
  variants: [
    { id: 'mint', swatch: C.mint, params: { body: C.mint } },
    { id: 'pink', swatch: C.pink, params: { body: C.pink } },
    { id: 'white', swatch: C.white, params: { body: '#f1ece4' } },
  ],
  model: (p) => {
    const body = p.body ?? C.mint;
    return [
      lathe(0, 0, 0, [[0, 0.14], [0.36, 0.18], [0.4, 0.19]], body, {
        open: true,
        inner: shade(body, 0.4),
        bands: [{ z0: 0.33, z1: 0.4, color: lighten(body, 0.2) }],
      }),
      ball(0.03, -0.02, 0.38, 0.07, C.paper),
    ];
  },
});
