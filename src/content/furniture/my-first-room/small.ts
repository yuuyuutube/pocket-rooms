import { box, circ3, curvedFront, ellipsoid, hexa, prismY, rbox, ngon, topRect, tube, type Decal, type P3, type Prim } from '../../../art/iso3d';
import { lighten, rgba, shade } from '../../../art/color';
import { builtIn, surface } from '../../define';
import { C, SERIES_ID, heartXZ } from './palette';

/** A closed book lying flat, centred at (cx, cy) on height z. */
function flatBook(cx: number, cy: number, z: number, w: number, d: number, t: number, col: string): Prim[] {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - d / 2, y1 = cy + d / 2;
  const c = 0.012;
  return [
    box(x0, y0, z, x1, y1, z + c, col, { outline: false }),
    box(x0 + 0.015, y0 + 0.01, z + c, x1 - 0.01, y1 - 0.01, z + t - c, C.paper, {
      decals: [
        { pts: [[x1 - 0.01, y0 + 0.02, z + t / 2], [x1 - 0.01, y1 - 0.02, z + t / 2]], stroke: rgba('#c8b9a0', 0.8), width: 0.8, open: true, normal: [1, 0, 0] },
        { pts: [[x0 + 0.03, y1 - 0.01, z + t / 2], [x1 - 0.03, y1 - 0.01, z + t / 2]], stroke: rgba('#c8b9a0', 0.8), width: 0.8, open: true, normal: [0, 1, 0] },
      ],
    }),
    box(x0, y0, z + t - c, x1, y1, z + t, col, {
      top: lighten(col, 0.12),
      decals: [{ pts: topRect(x0 + w * 0.2, y0 + d * 0.3, x1 - w * 0.2, y0 + d * 0.45, z + t + 0.001), fill: rgba('#fffaf0', 0.7), normal: [0, 0, 1] }],
    }),
    box(x0 - 0.008, y0, z, x0 + 0.015, y1, z + t, shade(col, 0.08), { outline: false }),
  ];
}

export const book = builtIn({
  id: 'mfr-book',
  name: '書本',
  category: 'small',
  collectionId: SERIES_ID,
  tags: ['書', '小物'],
  footprint: { w: 0.375, d: 0.375 },
  height: 0.08,
  stackTags: ['small'],
  surfaces: [surface('top', 0.0, 0.0, 0.375, 0.375, 0.08, ['small'])],
  variants: [
    { id: 'coral', swatch: C.coral, params: { cover: C.coral } },
    { id: 'navy', swatch: C.navy, params: { cover: C.navy } },
    { id: 'mint', swatch: C.mint, params: { cover: C.teal } },
  ],
  model: (p) => flatBook(0, 0, 0, 0.32, 0.25, 0.075, p.cover ?? C.coral),
});

export const bookStack = builtIn({
  id: 'mfr-book-stack',
  name: '疊放的書',
  category: 'small',
  collectionId: SERIES_ID,
  tags: ['書', '小物'],
  footprint: { w: 0.375, d: 0.375 },
  height: 0.24,
  stackTags: ['small'],
  surfaces: [surface('top', 0.0, 0.0, 0.375, 0.375, 0.24, ['small'])],
  variants: [{ id: 'mix', swatch: C.sky, params: {} }],
  model: () => [
    ...flatBook(0.0, 0.0, 0, 0.34, 0.27, 0.08, C.sky),
    ...flatBook(0.015, -0.01, 0.08, 0.3, 0.24, 0.07, C.butter),
    ...flatBook(-0.01, 0.01, 0.15, 0.28, 0.22, 0.09, C.rose),
  ],
});

export const plushBear = builtIn({
  id: 'mfr-plush-bear',
  name: '玩偶',
  category: 'small',
  collectionId: SERIES_ID,
  tags: ['玩偶', '小熊'],
  footprint: { w: 0.375, d: 0.375 },
  height: 0.62,
  artScale: 1.25,
  joinedSurfaces: true,
  stackTags: ['soft', 'small'],
  variants: [
    { id: 'honey', swatch: '#d9a36a', params: { fur: '#d9a36a', bow: C.rose } },
    { id: 'cream', swatch: '#f3e3c8', params: { fur: '#f3e3c8', bow: C.sky } },
    { id: 'pink', swatch: C.pink, params: { fur: '#f5bccb', bow: C.butter } },
  ],
  model: (p) => {
    const fur = p.fur ?? '#d9a36a';
    const bow = p.bow ?? C.rose;
    const light = lighten(fur, 0.45);
    const head: P3 = [0, -0.005, 0.34], headSize: P3 = [0.125, 0.09, 0.105];
    const belly: P3 = [0, 0, 0.145], bellySize: P3 = [0.1, 0.078, 0.135];
    const snout: P3 = [0, 0.078, 0.305], snoutSize: P3 = [0.046, 0.03, 0.034];
    const ears = [-0.105, 0.105].map((x) => {
      const center: P3 = [x, -0.005, 0.43], size: P3 = [0.055, 0.042, 0.055];
      return ellipsoid(center, size, fur, { decals: curvedFront(center, size, x, 0.435, 0.028, 0.031, light) });
    });
    return [
      ...ears,
      ellipsoid(belly, bellySize, fur, { decals: curvedFront(belly, bellySize, 0, 0.145, 0.055, 0.075, light) }),
      ...[-1, 1].map((side) => ellipsoid([side * 0.102, 0.005, 0.18], [0.046, 0.052, 0.082], fur)),
      ...[-1, 1].map((side) => {
        const center: P3 = [side * 0.063, 0.068, 0.045], size: P3 = [0.055, 0.068, 0.045];
        return ellipsoid(center, size, fur, { decals: curvedFront(center, size, center[0], 0.045, 0.026, 0.023, light) });
      }),
      ellipsoid(head, headSize, fur, { decals: [
        ...curvedFront(head, headSize, -0.047, 0.353, 0.009, 0.013, '#3b2f3a'),
        ...curvedFront(head, headSize, 0.047, 0.353, 0.009, 0.013, '#3b2f3a'),
      ] }),
      ellipsoid(snout, snoutSize, light, { decals: curvedFront(snout, snoutSize, 0, 0.315, 0.013, 0.009, '#3b2f3a') }),
      ellipsoid([-0.027, 0.078, 0.246], [0.031, 0.017, 0.025], bow),
      ellipsoid([0.027, 0.078, 0.246], [0.031, 0.017, 0.025], bow),
      ellipsoid([0, 0.088, 0.246], [0.014, 0.014, 0.017], shade(bow, 0.12)),
    ];
  },
});

export const cushion = builtIn({
  id: 'mfr-cushion',
  name: '抱枕',
  category: 'small',
  collectionId: SERIES_ID,
  tags: ['抱枕', '布'],
  footprint: { w: 0.5, d: 0.5 },
  height: 0.18,
  stackTags: ['soft', 'small'],
  variants: [
    { id: 'pink', swatch: C.pink, params: { fab: C.pink, accent: C.white } },
    { id: 'butter', swatch: C.butter, params: { fab: C.butter, accent: C.coral } },
    { id: 'mint', swatch: C.mint, params: { fab: C.mint, accent: C.white } },
    { id: 'navy', swatch: C.navy, params: { fab: C.navy, accent: C.butter } },
  ],
  model: (p) => {
    const fab = p.fab ?? C.pink;
    const acc = p.accent ?? C.white;
    const z = 0.181;
    return [
      rbox(-0.2, -0.2, 0, 0.2, 0.2, 0.06, 0.1, shade(fab, 0.08), { taper: 1.1, seg: 6 }),
      rbox(-0.22, -0.22, 0.06, 0.22, 0.22, 0.18, 0.12, fab, {
        taper: 0.78,
        seg: 6,
        decals: [
          { pts: heartXZ(0, 0, 0.07).map(([x, y]): P3 => [x, -y, z]), fill: acc, normal: [0, 0, 1] },
        ],
      }),
    ];
  },
});

export const photoFrame = builtIn({
  id: 'mfr-photo-frame',
  name: '相框',
  category: 'small',
  collectionId: SERIES_ID,
  tags: ['小物', '回憶'],
  footprint: { w: 0.375, d: 0.375 },
  height: 0.38,
  artScale: 1.15,
  stackTags: ['small'],
  variants: [
    { id: 'wood', swatch: C.woodLight, params: { frame: C.woodLight } },
    { id: 'pink', swatch: C.pink, params: { frame: C.pink } },
    { id: 'gold', swatch: C.gold, params: { frame: C.gold } },
  ],
  model: (p) => {
    const fr = p.frame ?? C.woodLight;
    const A: P3 = [-0.13, 0.04, 0];
    const B: P3 = [0.13, 0.04, 0];
    const D: P3 = [-0.13, -0.02, 0.32];
    const at = (u: number, v: number, off = 0.004): P3 => [A[0] + (B[0] - A[0]) * u, A[1] + (D[1] - A[1]) * v + off, A[2] + (D[2] - A[2]) * v];
    const quad = (u0: number, v0: number, u1: number, v1: number, off = 0.004): P3[] => [at(u0, v0, off), at(u1, v0, off), at(u1, v1, off), at(u0, v1, off)];
    const hill: P3[] = [at(0.17, 0.17), at(0.83, 0.17), at(0.83, 0.42), at(0.65, 0.5), at(0.45, 0.4), at(0.17, 0.48)];
    return [
      tube([[0, 0.0, 0.12], [0, -0.1, 0.0]], shade(fr, 0.2), 2, { layer: -1 }),
      hexa([[-0.13, 0.01, 0], [0.13, 0.01, 0], [0.13, 0.04, 0], [-0.13, 0.04, 0], [-0.13, -0.05, 0.32], [0.13, -0.05, 0.32], [0.13, -0.02, 0.32], [-0.13, -0.02, 0.32]], fr, {
        decals: [
          { pts: quad(0.14, 0.14, 0.86, 0.86), fill: '#cfe8f6' },
          { pts: hill, fill: C.leafLight },
          { pts: circ3(at(0.7, 0.7, 0.005), [1, 0, 0], [0, -0.18, 0.98], 0.035, 12), fill: C.butter },
          { pts: quad(0.14, 0.14, 0.86, 0.86, 0.006), fill: 'none', stroke: rgba(shade(fr, 0.5), 0.6), width: 1 },
        ],
      }),
    ];
  },
});

export const laptop = builtIn({
  id: 'mfr-laptop',
  name: '筆記型電腦',
  category: 'appliance',
  collectionId: SERIES_ID,
  tags: ['電器', '工作'],
  footprint: { w: 0.5, d: 0.5 },
  height: 0.3,
  stackTags: ['small', 'appliance'],
  variants: [
    { id: 'silver', swatch: C.silver, params: { body: '#dfe3ea' } },
    { id: 'pink', swatch: C.pink, params: { body: '#f6cbd6' } },
    { id: 'mint', swatch: C.mint, params: { body: '#c8eadc' } },
  ],
  model: (p) => {
    const body = p.body ?? '#dfe3ea';
    const A: P3 = [-0.2, -0.1, 0.03];
    const B: P3 = [0.2, -0.1, 0.03];
    const D: P3 = [-0.2, -0.2, 0.3];
    const at = (u: number, v: number, off = 0.004): P3 => [A[0] + (B[0] - A[0]) * u, A[1] + (D[1] - A[1]) * v + off, A[2] + (D[2] - A[2]) * v];
    const quad = (u0: number, v0: number, u1: number, v1: number, off = 0.004): P3[] => [at(u0, v0, off), at(u1, v0, off), at(u1, v1, off), at(u0, v1, off)];
    const keys: Decal[] = [];
    for (let r = 0; r < 3; r++) keys.push({ pts: [[-0.15, -0.06 + r * 0.045, 0.031], [0.15, -0.06 + r * 0.045, 0.031]], stroke: rgba(shade(body, 0.4), 0.55), width: 1.6, open: true, normal: [0, 0, 1] });
    return [
      rbox(-0.2, -0.1, 0, 0.2, 0.17, 0.03, 0.02, body, {
        top: lighten(body, 0.1),
        decals: [{ pts: topRect(-0.17, -0.08, 0.17, 0.06, 0.0305), fill: shade(body, 0.12), normal: [0, 0, 1] }, ...keys, { pts: topRect(-0.06, 0.08, 0.06, 0.15, 0.0305), fill: shade(body, 0.08), normal: [0, 0, 1] }],
      }),
      hexa([[-0.2, -0.12, 0.03], [0.2, -0.12, 0.03], [0.2, -0.1, 0.03], [-0.2, -0.1, 0.03], [-0.2, -0.22, 0.3], [0.2, -0.22, 0.3], [0.2, -0.2, 0.3], [-0.2, -0.2, 0.3]], body, {
        decals: [
          { pts: quad(0.06, 0.08, 0.94, 0.92), fill: '#41557f' },
          { pts: quad(0.12, 0.62, 0.6, 0.78, 0.005), fill: rgba(C.pink, 0.9) },
          { pts: quad(0.12, 0.42, 0.85, 0.52, 0.005), fill: rgba('#ffffff', 0.5) },
          { pts: quad(0.12, 0.26, 0.7, 0.34, 0.005), fill: rgba('#ffffff', 0.35) },
          { pts: heartXZ(0, 0.165, 0.05).map(([x, z]): P3 => [x, -0.123 - (z - 0.03) * 0.37, z]), fill: C.rose, normal: [0, -1, 0.37] },
        ],
      }),
    ];
  },
});

export const alarmClock = builtIn({
  id: 'mfr-alarm-clock',
  name: '復古鬧鐘',
  category: 'small',
  collectionId: SERIES_ID,
  tags: ['時鐘', '復古'],
  footprint: { w: 0.375, d: 0.375 },
  height: 0.48,
  artScale: 1.3,
  joinedSurfaces: true,
  stackTags: ['small'],
  variants: [
    { id: 'red', swatch: C.red, params: { body: C.red } },
    { id: 'mint', swatch: C.mint, params: { body: C.teal } },
    { id: 'butter', swatch: C.butter, params: { body: C.mustard } },
  ],
  model: (p) => {
    const body = p.body ?? C.red;
    const yf = 0.0605;
    // A slightly more compact case leaves daylight above both splayed feet.
    const cz = 0.19;
    const clockLine = (x0: number, z0: number, x1: number, z1: number, width: number, color: string): Decal => {
      const length = Math.hypot(x1 - x0, z1 - z0);
      const dx = -(z1 - z0) / length * width / 2, dz = (x1 - x0) / length * width / 2;
      return { pts: [[x0 + dx, yf + 0.003, z0 + dz], [x0 - dx, yf + 0.003, z0 - dz], [x1 - dx, yf + 0.003, z1 - dz], [x1 + dx, yf + 0.003, z1 + dz]], fill: color, normal: [0, 1, 0] };
    };
    const ticks: Decal[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r0 = i % 3 ? 0.063 : 0.056;
      ticks.push(clockLine(Math.cos(a) * r0, cz + Math.sin(a) * r0, Math.cos(a) * 0.07, cz + Math.sin(a) * 0.07, i % 3 ? 0.01 : 0.018, C.ink));
    }
    return [
      ...[-1, 1].flatMap((side) => [
        // Splay each leg from its case attachment to a wider ground-level pad.
        hexa([
          [side * 0.1 - 0.016, -0.022, 0.025], [side * 0.1 + 0.016, -0.022, 0.025],
          [side * 0.1 + 0.016, 0.022, 0.025], [side * 0.1 - 0.016, 0.022, 0.025],
          [side * 0.065 - 0.014, -0.022, 0.15], [side * 0.065 + 0.014, -0.022, 0.15],
          [side * 0.065 + 0.014, 0.022, 0.15], [side * 0.065 - 0.014, 0.022, 0.15],
        ], C.ink),
        ellipsoid([side * 0.1, 0, 0.025], [0.03, 0.04, 0.025], C.ink),
      ]),
      ...[-1, 1].flatMap((side) => [
        box(side * 0.1 - 0.008, -0.008, 0.22, side * 0.1 + 0.008, 0.008, 0.315, C.gold),
        ellipsoid([side * 0.1, 0, 0.315], [0.05, 0.04, 0.045], C.gold),
      ]),
      prismY(ngon(0, cz, 0.105, 22), -0.06, 0.06, body, {
        decals: [
          { pts: circ3([0, yf, cz], [1, 0, 0], [0, 0, 1], 0.083, 24), fill: '#fffaf0' },
          ...ticks,
          clockLine(0, cz, 0, cz + 0.053, 0.019, C.ink),
          clockLine(0, cz, 0.039, cz - 0.018, 0.019, C.ink),
        ],
      }),
      box(-0.008, -0.008, 0.275, 0.008, 0.008, 0.325, C.gold),
    ];
  },
});
