/** Warm Woodland Christmas: original unoutlined, chibi-scale furniture. */
import { box, circ3, curvedFront, ellipsoid, flat, frontRect, ngon, prism, prismY, rbox, roundRect, topRect, type Decal, type P2, type P3, type Prim } from '../../../art/iso3d';
import { lighten, shade } from '../../../art/color';
import { builtIn, surface } from '../../define';
import { plaidFabric } from '../../../art/patterns';

const S = 'warm-christmas';
const C = { red: '#c84d58', green: '#387c64', pine: '#397c62', cream: '#fff0d7', snow: '#faf8ee', gold: '#e9ba62', wood: '#b77c50', dark: '#704d3e', ink: '#494353', blue: '#80b5cf' };
const palettes = [
  { id: 'classic', swatch: C.green, params: { pine: C.pine, accent: C.red, ribbon: C.gold } },
  { id: 'champagne', swatch: C.cream, params: { pine: '#a9bda2', accent: C.cream, ribbon: C.gold } },
  { id: 'snow', swatch: C.blue, params: { pine: '#c4e0de', accent: '#6b9dbe', ribbon: '#faf4e6' } },
];
function star(cx: number, z: number, size: number, y: number, color = C.gold): Prim[] {
  const pts = Array.from({ length: 10 }, (_, i): P2 => {
    const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? size * 0.45 : size;
    return [cx + Math.cos(a) * r, z + Math.sin(a) * r];
  });
  return pts.map((a, i) => prismY([[cx, z], a, pts[(i + 1) % 10]], y - 0.024, y + 0.024, color));
}
function bow(x: number, y: number, z: number, s: number, color: string): Prim[] {
  return [
    ellipsoid([x - s * 0.55, y, z], [s * 0.65, s * 0.28, s * 0.45], color),
    ellipsoid([x + s * 0.55, y, z], [s * 0.65, s * 0.28, s * 0.45], color),
    prismY([[x - s * 0.12, z], [x - s * 0.7, z - s * 1.2], [x - s * 0.25, z - s], [x, z - s * 1.2], [x + s * 0.15, z]], y - s * 0.1, y + s * 0.12, color),
    prismY([[x + s * 0.12, z], [x + s * 0.7, z - s * 1.2], [x + s * 0.25, z - s], [x, z - s * 1.2], [x - s * 0.15, z]], y - s * 0.1, y + s * 0.12, color),
    ellipsoid([x, y + s * 0.12, z], [s * 0.3, s * 0.3, s * 0.34], lighten(color, 0.12)),
  ];
}
const disc = (x: number, y: number, z: number, r: number, h: number, color: string, taper = 1) => prism(ngon(x, y, r, 24), z, z + h, color, { taper });
function branchTier(z: number, r: number, h: number, color: string): Prim {
  return prism(ngon(0, 0, r, 16, Math.PI / 16), z, z + h, color, { taper: 0.025 });
}

export const christmasTree = builtIn({
  id: 'xmas-tree', name: '星願聖誕樹', category: 'plant', collectionId: S,
  tags: ['聖誕', '樹', '星星', '冬季'], footprint: { w: 2, d: 2 }, height: 2.4,
  joinedSurfaces: true, variants: palettes,
  animation: { frames: 4, fps: 2 },
  model: (p) => {
    const pine = p.pine ?? C.pine, accent = p.accent ?? C.red, ribbon = p.ribbon ?? C.gold;
    const parts: Prim[] = [disc(0, 0, 0, 0.34, 0.36, C.wood, 1.15), disc(0, 0, 0.33, 0.39, 0.065, C.gold), box(-0.07, -0.07, 0.35, 0.07, 0.07, 0.67, C.dark), branchTier(0.58, 0.78, 0.94, pine), branchTier(0.98, 0.57, 0.87, lighten(pine, 0.04)), branchTier(1.46, 0.37, 0.77, lighten(pine, 0.09)), ...star(0, 2.22, 0.18, 0, ribbon)];
    for (const [z, r, count, phase] of [[0.79, 0.62, 7, 0], [1.2, 0.44, 6, 0.4], [1.66, 0.26, 4, 0.2]]) {
      for (let i = 0; i < count; i++) {
        const a = i / count * Math.PI * 2 + phase;
        const color = i % 3 === 0 ? ribbon : i % 3 === 1 ? accent : C.cream;
        const lit = (i + Number(p.__frame ?? 0)) % 4 < 2;
        parts.push(ellipsoid([Math.cos(a) * r, Math.sin(a) * r, z + (i % 2) * 0.07], [0.075, 0.075, 0.085], lit ? lighten(color, 0.55) : color));
      }
    }
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      parts.push(box(Math.cos(a) * 0.36 - 0.012, Math.sin(a) * 0.36 - 0.012, 0.03, Math.cos(a) * 0.36 + 0.012, Math.sin(a) * 0.36 + 0.012, 0.32, shade(C.wood, 0.14)));
    }
    return parts;
  },
});

export const fireplace = builtIn({
  id: 'xmas-fireplace', name: '聖誕襪暖爐', category: 'storage', collectionId: S,
  tags: ['聖誕', '壁爐', '襪子', '冬季'], footprint: { w: 2, d: 1 }, height: 1.3,
  surfaces: [surface('top', 0.08, 0.08, 1.92, 0.85, 1.3, ['small', 'soft', 'appliance'])],
  joinedSurfaces: true,
  animation: { frames: 4, fps: 6 },
  variants: [{ id: 'cream', swatch: C.cream, params: { stone: C.cream } }, { id: 'sage', swatch: '#b9ccbb', params: { stone: '#b9ccbb' } }],
  model: (p) => {
    const stone = p.stone ?? C.cream;
    const phase = Number(p.__frame ?? 0) % 4, wind = [-0.055, 0.025, 0.07, -0.015][phase];
    const parts: Prim[] = [
      rbox(-0.98, -0.44, 0, 0.98, 0.43, 0.1, 0.06, stone),
      box(-0.88, -0.39, 0.1, 0.88, -0.36, 1.18, stone),
      box(-0.79, -0.36, 0.1, 0.79, -0.28, 1.16, '#59484b'),
      box(-0.88, -0.35, 0.1, -0.49, 0.3, 0.48, stone), box(0.49, -0.35, 0.1, 0.88, 0.3, 0.48, stone),
      box(-0.88, -0.35, 0.47, -0.68, 0.3, 1.18, stone), box(0.68, -0.35, 0.47, 0.88, 0.3, 1.18, stone),
      box(-0.88, -0.35, 1.02, 0.88, 0.3, 1.18, stone),
      rbox(-0.99, -0.44, 1.16, 0.99, 0.43, 1.3, 0.05, C.wood, { top: lighten(C.wood, 0.2) }),
      ellipsoid([-0.13, 0.02, 0.16], [0.36, 0.07, 0.065], C.dark), ellipsoid([0.13, 0.12, 0.18], [0.3, 0.07, 0.065], shade(C.wood, 0.1)),
      prismY([[-0.29, 0.18], [-0.26 + wind, 0.4], [-0.09, 0.33], [0.01 + wind, 0.67 + phase % 2 * 0.08], [0.15, 0.4], [0.24 - wind, 0.48], [0.3, 0.2]], 0.035, 0.065, '#e89447'),
      prismY([[-0.14, 0.19], [-0.1 - wind, 0.36], [0.01, 0.32], [0.07 - wind, 0.48 + (3 - phase) * 0.025], [0.16, 0.21]], 0.067, 0.075, '#ffe29a'),
    ];
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 12, b = (i + 1) * Math.PI / 12;
      parts.push(prismY([[Math.cos(a) * 0.49, 0.43 + Math.sin(a) * 0.49], [Math.cos(a) * 0.68, 0.43 + Math.sin(a) * 0.68], [Math.cos(b) * 0.68, 0.43 + Math.sin(b) * 0.68], [Math.cos(b) * 0.49, 0.43 + Math.sin(b) * 0.49]], -0.35, 0.3, i % 2 ? stone : lighten(stone, 0.06)));
      parts.push(prismY([[Math.cos(a) * 0.68, 0.43 + Math.sin(a) * 0.68], [Math.cos(a) * 0.68, 1.18], [Math.cos(b) * 0.68, 1.18], [Math.cos(b) * 0.68, 0.43 + Math.sin(b) * 0.68]], -0.35, 0.3, stone));
    }
    for (const [x, col] of [[-0.62, C.red], [0.6, C.green]] as const) {
      parts.push(prismY([[x - 0.1, 1.19], [x + 0.1, 1.19], [x + 0.1, 0.87], [x + 0.2, 0.82], [x + 0.18, 0.73], [x - 0.08, 0.73], [x - 0.13, 0.82]], 0.315, 0.365, col));
      parts.push(rbox(x - 0.13, 0.31, 1.08, x + 0.13, 0.38, 1.2, 0.025, C.snow));
      parts.push(...star(x, 0.95, 0.043, 0.39, C.gold));
    }
    return parts;
  },
});

export const christmasSofa = builtIn({
  id: 'xmas-sofa', name: '冬日格紋沙發', category: 'sofa', collectionId: S,
  tags: ['聖誕', '沙發', '格紋', '毛毯'], footprint: { w: 2, d: 1 }, height: 1.08, joinedSurfaces: true,
  surfaces: [surface('seat', 0.24, 0.4, 1.76, 0.92, 0.5, ['soft'])],
  variants: [{ id: 'berry', swatch: C.red, params: { fabric: C.red, accent: C.green } }, { id: 'forest', swatch: C.green, params: { fabric: C.green, accent: C.red } }],
  model: (p) => {
    const fabric = p.fabric ?? C.red, accent = p.accent ?? C.green;
    return [
      ...[-0.8, 0.8].flatMap((x) => [-0.3, 0.3].map((y) => rbox(x - 0.06, y - 0.06, 0, x + 0.06, y + 0.06, 0.14, 0.025, C.dark))),
      plaidFabric(rbox(-0.96, -0.45, 0.09, 0.96, 0.45, 0.32, 0.12, shade(fabric, 0.08))),
      plaidFabric(prismY(roundRect(-0.96, 0.29, 0.96, 1.08, 0.2, 7), -0.46, -0.22, fabric)),
      ...[-0.73, 0.02].map((x) => plaidFabric(rbox(x, -0.21, 0.32, x + 0.71, 0.43, 0.5, 0.12, lighten(fabric, 0.07)))),
      plaidFabric(rbox(-0.97, -0.34, 0.26, -0.73, 0.46, 0.74, 0.11, fabric)), plaidFabric(rbox(0.73, -0.34, 0.26, 0.97, 0.46, 0.74, 0.11, fabric)),
      plaidFabric(rbox(-0.63, -0.17, 0.49, -0.24, 0.02, 0.86, 0.09, accent), 0.12),
      rbox(0.35, -0.12, 0.5, 0.69, 0.42, 0.53, 0.025, C.cream),
      box(0.35, 0.4, 0.28, 0.69, 0.44, 0.52, C.cream),
      ...[0.38, 0.46, 0.54, 0.62].map((x) => box(x, 0.415, 0.24, x + 0.025, 0.445, 0.3, C.cream)),
    ];
  },
});

export const cookieTable = builtIn({
  id: 'xmas-cookie-table', name: '糖霜薑餅茶几', category: 'table', collectionId: S,
  tags: ['聖誕', '茶几', '薑餅', '餅乾'], footprint: { w: 2, d: 1 }, height: 0.6, joinedSurfaces: true,
  surfaces: [surface('top', 0.12, 0.12, 1.88, 0.88, 0.6, ['small', 'soft', 'appliance'])],
  variants: [{ id: 'ginger', swatch: C.wood }, { id: 'cocoa', swatch: C.dark, params: { cookie: C.dark } }],
  model: (p) => {
    const cookie = p.cookie ?? '#c38b55';
    return [
      ...[-0.72, 0.72].flatMap((x) => [-0.26, 0.26].map((y) => rbox(x - 0.08, y - 0.08, 0, x + 0.08, y + 0.08, 0.46, 0.05, shade(cookie, 0.15)))),
      rbox(-0.96, -0.44, 0.43, 0.96, 0.44, 0.58, 0.16, cookie),
      rbox(-0.9, -0.38, 0.575, 0.9, 0.38, 0.6, 0.14, C.snow),
      ...[-0.65, -0.3, 0.05, 0.4, 0.72].map((x) => ellipsoid([x, 0.405, 0.54], [0.07, 0.025, 0.065], C.snow)),
      ...[-0.65, -0.3, 0.05, 0.4, 0.72].map((x) => ellipsoid([x, -0.405, 0.54], [0.07, 0.025, 0.065], C.snow)),
    ];
  },
});

export const snowWindow = builtIn({
  id: 'xmas-snow-window', name: '雪夜小屋窗', category: 'wall', collectionId: S,
  tags: ['聖誕', '窗戶', '雪景', '窗簾'], footprint: { w: 1.5, d: 0.2 }, height: 1.35,
  placement: 'wall', wallElevation: 0.9, joinedSurfaces: true,
  variants: [{ id: 'berry', swatch: C.red, params: { curtain: C.red } }, { id: 'forest', swatch: C.green, params: { curtain: C.green } }],
  model: (p) => {
    const curtain = p.curtain ?? C.red, y = -0.07;
    const glass: Decal[] = [{ pts: [[-0.6, y + 0.002, 0.18], [0.6, y + 0.002, 0.18], [0.6, y + 0.002, 0.38], [0.15, y + 0.002, 0.48], [-0.6, y + 0.002, 0.32]], fill: '#d4e6ed' }];
    for (const [x, z, s] of [[-0.35, 0.5, 0.2], [0.32, 0.42, 0.15]]) glass.push({ pts: [[x - s, y + 0.004, z - 0.1], [x + s, y + 0.004, z - 0.1], [x, y + 0.004, z + s * 2]], fill: '#80b7bc' });
    for (const [x, z] of [[-0.35, 0.93], [0.22, 0.8], [0.43, 1.03], [-0.05, 0.6]]) glass.push({ pts: circ3([x, y + 0.008, z], [1, 0, 0], [0, 0, 1], 0.016, 8), fill: C.snow });
    return [
      box(-0.64, -0.1, 0.13, 0.64, y, 1.23, '#527e9f', { decals: glass }),
      box(-0.73, -0.1, 0.1, -0.62, 0.015, 1.28, C.wood), box(0.62, -0.1, 0.1, 0.73, 0.015, 1.28, C.wood),
      box(-0.62, -0.1, 1.18, 0.62, 0.015, 1.28, C.wood), box(-0.62, -0.1, 0.1, 0.62, 0.015, 0.2, C.wood),
      box(-0.027, -0.06, 0.2, 0.027, 0.025, 1.18, C.cream), box(-0.62, -0.06, 0.65, 0.62, 0.025, 0.7, C.cream),
      rbox(-0.75, -0.1, 0, 0.75, 0.1, 0.12, 0.04, C.wood), rbox(-0.7, -0.05, 0.115, 0.7, 0.09, 0.17, 0.06, C.snow),
      ...[-1, 1].map((side) => prismY([[side * 0.72, 0.28], [side * 0.42, 0.32], [side * 0.55, 0.77], [side * 0.42, 1.29], [side * 0.72, 1.29]], 0.025, 0.075, curtain)),
      ...[-0.6, 0.6].map((x) => box(x - 0.1, 0.07, 0.72, x + 0.1, 0.09, 0.78, C.gold)),
      ...[-0.65, 0.65].map((x) => box(x - 0.03, -0.01, 1.22, x + 0.03, 0.1, 1.32, C.dark)),
      rbox(-0.78, 0.06, 1.28, 0.78, 0.12, 1.35, 0.025, C.dark),
    ];
  },
});

export const wreath = builtIn({
  id: 'xmas-wreath', name: '鈴鐺聖誕花圈', category: 'wall', collectionId: S,
  tags: ['聖誕', '花圈', '蝴蝶結', '鈴鐺'], footprint: { w: 1, d: 0.2 }, height: 1.05, placement: 'wall', wallElevation: 1.5, joinedSurfaces: true,
  variants: [{ id: 'classic', swatch: C.green }, { id: 'snow', swatch: '#a8ceca', params: { leaf: '#a8ceca', ribbon: C.blue } }],
  model: (p) => {
    const parts: Prim[] = [], leaf = p.leaf ?? C.green;
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      parts.push(ellipsoid([Math.cos(a) * 0.3, 0, 0.55 + Math.sin(a) * 0.3], [0.14, 0.085, 0.14], i % 2 ? leaf : lighten(leaf, 0.12)));
      if (i % 3 === 1) parts.push(ellipsoid([Math.cos(a) * 0.32, 0.086, 0.55 + Math.sin(a) * 0.32], [0.037, 0.025, 0.037], C.red));
    }
    parts.push(...bow(0, 0.08, 0.9, 0.13, p.ribbon ?? C.red));
    for (const [x, z] of [[-0.1, 0.18], [0.1, 0.18], [0, 0.1]]) parts.push(ellipsoid([x, 0.08, z], [0.075, 0.06, 0.08], C.gold), box(x - 0.007, 0, z, x + 0.007, 0.02, 0.31, C.gold));
    return parts;
  },
});

export const christmasRug = builtIn({
  id: 'xmas-rug', name: '雪花絨毯', category: 'rug', collectionId: S,
  tags: ['聖誕', '雪花', '地毯'], footprint: { w: 3, d: 2 }, height: 0.025, placement: 'rug', joinedSurfaces: true,
  variants: [{ id: 'cream', swatch: C.cream, params: { fabric: C.cream, motif: C.red } }, { id: 'forest', swatch: C.green, params: { fabric: C.green, motif: C.cream } }],
  model: (p) => {
    const decals: Decal[] = [];
    const motif = p.motif ?? C.red, fabric = p.fabric ?? C.cream;
    const flake = (cx: number, cy: number, size: number) => {
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3, u = [Math.cos(a), Math.sin(a)], v = [-u[1], u[0]];
        const at = (r: number, side: number): P3 => [cx + (u[0] * r + v[0] * side) * size, cy + (u[1] * r + v[1] * side) * size, 0.028];
        decals.push({ pts: [at(0, -0.018), at(0.67, -0.018), at(0.7, 0), at(0.67, 0.018), at(0, 0.018)], fill: motif });
        for (const r of [0.26, 0.46]) for (const side of [-1, 1]) decals.push({ pts: [at(r, 0), at(r + 0.13, side * 0.13), at(r + 0.16, side * 0.105), at(r + 0.045, 0)], fill: motif });
        decals.push({ pts: [at(0.83, 0), at(0.88, 0.035), at(0.93, 0), at(0.88, -0.035)], fill: '#d3aa6e' });
      }
    };
    flake(0, 0, 0.72); flake(-0.94, 0, 0.3); flake(0.94, 0, 0.3);
    for (let x = -1.16; x <= 1.17; x += 0.145) for (const y of [-0.7, 0.7]) {
      decals.push({ pts: [[x - 0.035, y, 0.028], [x, y + 0.04, 0.028], [x + 0.035, y, 0.028], [x, y - 0.04, 0.028]], fill: motif });
    }
    for (const x of [-1.2, 1.2]) for (let y = -0.45; y <= 0.46; y += 0.15) decals.push({ pts: circ3([x, y, 0.028], [1, 0, 0], [0, 1, 0], 0.015, 8), fill: motif });
    for (const y of [-0.58, 0.58]) decals.push({ pts: topRect(-1.1, y - 0.007, 1.1, y + 0.007, 0.027), fill: '#d3aa6e' });
    return [rbox(-1.47, -0.97, 0, 1.47, 0.97, 0.025, 0.2, motif), rbox(-1.4, -0.9, 0.01, 1.4, 0.9, 0.025, 0.17, '#d3aa6e'), rbox(-1.37, -0.87, 0.015, 1.37, 0.87, 0.025, 0.15, motif), rbox(-1.32, -0.82, 0.02, 1.32, 0.82, 0.025, 0.13, fabric, { decals })];
  },
});

export const gift = builtIn({
  id: 'xmas-gift', name: '蝴蝶結禮物盒', category: 'small', collectionId: S,
  tags: ['聖誕', '禮物', '盒子', '堆疊'], footprint: { w: 0.75, d: 0.75 }, height: 0.55, stackTags: ['small'], joinedSurfaces: true,
  surfaces: [surface('top', 0, 0, 0.75, 0.75, 0.55, ['small', 'soft'])],
  variants: palettes.map((p) => ({ id: p.id, swatch: p.params.accent, params: { color: p.params.accent, ribbon: p.params.ribbon } })),
  model: giftModel(0.36, 0.36, 0.46),
});

function giftModel(w: number, d: number, h: number) {
  return (p: Record<string, string>): Prim[] => {
    const color = p.color ?? C.red, ribbon = p.ribbon ?? C.gold;
    return [
      rbox(-w, -d, 0, w, d, h - 0.07, 0.025, color, { decals: [{ pts: frontRect(-0.035, 0, 0.035, h - 0.07, d + 0.001), fill: ribbon }, { pts: frontRect(-0.035, 0, 0.035, h - 0.07, -d - 0.001), fill: ribbon, normal: [0, -1, 0] }] }),
      rbox(-w - 0.012, -d - 0.012, h - 0.08, w + 0.012, d + 0.012, h, 0.02, lighten(color, 0.06), { decals: [{ pts: topRect(-0.035, -d, 0.035, d, h + 0.001), fill: ribbon }, { pts: topRect(-w, -0.035, w, 0.035, h + 0.002), fill: ribbon }, { pts: frontRect(-0.035, h - 0.08, 0.035, h, d + 0.013), fill: ribbon }] }),
      ellipsoid([-0.075, 0, h + 0.04], [0.095, 0.065, 0.04], ribbon),
      ellipsoid([0.075, 0, h + 0.04], [0.095, 0.065, 0.04], ribbon),
      prism([[0, 0], [-0.09, 0.18], [-0.015, 0.15], [0.03, 0.18], [0.045, 0]], h + 0.003, h + 0.015, ribbon),
      prism([[0, 0], [0.09, -0.18], [0.015, -0.15], [-0.03, -0.18], [-0.045, 0]], h + 0.003, h + 0.015, ribbon),
      ellipsoid([0, 0, h + 0.04], [0.038, 0.04, 0.05], lighten(ribbon, 0.12)),
    ];
  };
}
export const longGift = builtIn({
  id: 'xmas-long-gift', name: '長形聖誕禮盒', category: 'small', collectionId: S,
  tags: ['聖誕', '禮物', '盒子', '堆疊'], footprint: { w: 1, d: 0.5 }, height: 0.41, stackTags: ['small'], joinedSurfaces: true,
  surfaces: [surface('top', 0, 0, 1, 0.5, 0.41, ['small', 'soft'])],
  variants: palettes.map((p) => ({ id: p.id, swatch: p.params.accent, params: { color: p.params.accent, ribbon: p.params.ribbon } })),
  model: giftModel(0.48, 0.23, 0.32),
});

export const snowGlobe = builtIn({
  id: 'xmas-snow-globe', name: '雪人水晶球', category: 'small', collectionId: S,
  tags: ['聖誕', '雪人', '水晶球'], footprint: { w: 0.5, d: 0.5 }, height: 0.57, stackTags: ['small'],
  animation: { frames: 8, fps: 5 },
  variants: [{ id: 'berry', swatch: C.red }, { id: 'blue', swatch: C.blue, params: { base: C.blue } }],
  model: (p) => [
    disc(0, 0, 0, 0.21, 0.1, p.base ?? C.red), disc(0, 0, 0.09, 0.205, 0.025, C.gold), disc(0, 0, 0.11, 0.185, 0.02, C.snow),
    ellipsoid([0, 0, 0.225], [0.095, 0.085, 0.1], C.snow), ellipsoid([0, 0, 0.35], [0.068, 0.065, 0.065], C.snow),
    box(-0.075, -0.055, 0.286, 0.075, 0.065, 0.31, C.red), box(0.025, 0.06, 0.23, 0.065, 0.075, 0.3, C.red),
    ellipsoid([-0.026, 0.06, 0.365], [0.008, 0.008, 0.008], C.ink), ellipsoid([0.026, 0.06, 0.365], [0.008, 0.008, 0.008], C.ink),
    prismY([[-0.012, 0.346], [0.014, 0.34], [0.045, 0.346], [0, 0.356]], 0.065, 0.08, '#e9a051'),
    ...Array.from({ length: 9 }, (_, i) => {
      const z = 0.16 + ((i * 3 + 8 - Number(p.__frame ?? 0)) % 8) / 8 * 0.34;
      const radius = 0.16 * Math.sqrt(Math.max(0, 1 - ((z - 0.34) / 0.21) ** 2));
      return ellipsoid([Math.cos(i * 2.4) * radius, Math.sin(i * 2.4) * radius, z], [0.009, 0.009, 0.009], C.snow);
    }),
    ellipsoid([0, 0, 0.34], [0.215, 0.215, 0.23], '#bce6ea', { opacity: 0.22, layer: 2, decals: [{ pts: circ3([-0.09, 0.178, 0.42], [1, 0, 0], [0, 0, 1], 0.023, 14, 0.055), fill: '#ffffff', opacity: 0.75 }] }),
  ],
});

export const treeCake = builtIn({
  id: 'xmas-tree-cake', name: '星星聖誕樹蛋糕', category: 'food', collectionId: S,
  tags: ['聖誕', '蛋糕', '甜點'], footprint: { w: 0.5, d: 0.5 }, height: 0.55, stackTags: ['small'], joinedSurfaces: true,
  variants: [{ id: 'matcha', swatch: '#8fac77' }, { id: 'cream', swatch: C.cream, params: { icing: C.cream } }],
  model: (p) => {
    const icing = p.icing ?? '#8fac77';
    return [disc(0, 0, 0, 0.235, 0.025, C.snow), branchTier(0.025, 0.19, 0.25, icing), branchTier(0.17, 0.14, 0.22, lighten(icing, 0.06)), branchTier(0.31, 0.09, 0.16, lighten(icing, 0.1)), ...star(0, 0.485, 0.065, 0, C.gold), ...[[0.1, 0.1, 0.12], [-0.1, 0.08, 0.15], [0.04, 0.08, 0.29], [0, -0.1, 0.27]].map(([x, y, z]) => ellipsoid([x, y, z], [0.027, 0.027, 0.035], C.red))];
  },
});

export const cocoa = builtIn({
  id: 'xmas-cocoa', name: '棉花糖熱可可', category: 'food', collectionId: S,
  tags: ['聖誕', '飲料', '可可', '杯子'], footprint: { w: 0.5, d: 0.5 }, height: 0.36, stackTags: ['small'], joinedSurfaces: true,
  animation: { frames: 6, fps: 5 },
  variants: [{ id: 'berry', swatch: C.red }, { id: 'forest', swatch: C.green, params: { cup: C.green } }],
  model: (p) => {
    const cup = p.cup ?? C.red;
    const parts: Prim[] = [disc(0, 0, 0, 0.195, 0.02, C.cream), disc(0, 0, 0.02, 0.125, 0.23, cup, 1.18), disc(0, 0, 0.251, 0.136, 0.008, C.dark), ...star(0, 0.14, 0.047, 0.148, C.cream)];
    // A true open handle ring, with stems overlapping the mug wall.
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6, b = (i + 1) * Math.PI / 6;
      parts.push(prismY([[0.145 + Math.cos(a) * 0.082, 0.145 + Math.sin(a) * 0.09], [0.145 + Math.cos(a) * 0.115, 0.145 + Math.sin(a) * 0.12], [0.145 + Math.cos(b) * 0.115, 0.145 + Math.sin(b) * 0.12], [0.145 + Math.cos(b) * 0.082, 0.145 + Math.sin(b) * 0.09]], -0.025, 0.025, cup));
    }
    parts.push(ellipsoid([-0.025, 0, 0.275], [0.09, 0.085, 0.05], C.snow), ellipsoid([-0.025, 0, 0.32], [0.055, 0.05, 0.04], C.snow), rbox(0.045, 0.035, 0.255, 0.1, 0.09, 0.31, 0.015, C.cream), rbox(-0.095, 0.035, 0.26, -0.05, 0.085, 0.31, 0.012, C.cream));
    for (let puff = 0; puff < 2; puff++) {
      const phase = ((Number(p.__frame ?? 0) + puff * 3) % 6) / 6;
      const center = -0.06 + puff * 0.1;
      const left: P3[] = [], right: P3[] = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10, x = center + Math.sin(t * Math.PI * 2 + phase * Math.PI * 2) * 0.025;
        const z = 0.38 + t * 0.23 + phase * 0.04;
        left.push([x - 0.009 * (1 - t * 0.6), 0, z]); right.unshift([x + 0.009 * (1 - t * 0.6), 0, z]);
      }
      parts.push(flat([...left, ...right], '#ffffff', { layer: 3, decals: [] }));
    }
    return parts;
  },
});

export const reindeer = builtIn({
  id: 'xmas-reindeer', name: '紅鼻子馴鹿布偶', category: 'small', collectionId: S,
  tags: ['聖誕', '馴鹿', '布偶', '玩偶'], footprint: { w: 0.75, d: 0.75 }, height: 1.04, stackTags: ['soft', 'small'], joinedSurfaces: true,
  variants: [{ id: 'caramel', swatch: '#c39a72' }, { id: 'cream', swatch: '#e6d3ac', params: { fur: '#e6d3ac', scarf: C.green } }],
  model: (p) => {
    const fur = p.fur ?? '#c39a72', head: P3 = [0, 0.005, 0.65], radii: P3 = [0.24, 0.21, 0.23];
    const parts: Prim[] = [ellipsoid([0, -0.045, 0.31], [0.19, 0.15, 0.25], fur), ellipsoid([0, -0.2, 0.28], [0.06, 0.08, 0.06], C.cream)];
    for (const side of [-1, 1]) {
      parts.push(ellipsoid([side * 0.13, 0.075, 0.075], [0.105, 0.14, 0.075], shade(fur, 0.09)), ellipsoid([side * 0.19, 0.015, 0.31], [0.09, 0.09, 0.16], fur), ellipsoid([side * 0.25, -0.005, 0.74], [0.115, 0.06, 0.07], fur));
      parts.push(rbox(side * 0.145 - 0.025, -0.065, 0.79, side * 0.145 + 0.025, -0.02, 1.04, 0.02, C.dark), box(Math.min(side * 0.14, side * 0.24), -0.063, 0.94, Math.max(side * 0.14, side * 0.24), -0.023, 0.98, C.dark), box(side * 0.24 - 0.02, -0.063, 0.94, side * 0.24 + 0.02, -0.023, 1.02, C.dark));
    }
    parts.push(ellipsoid(head, radii, fur, { decals: [...curvedFront(head, radii, -0.085, 0.69, 0.018, 0.025, C.ink), ...curvedFront(head, radii, 0.085, 0.69, 0.018, 0.025, C.ink)] }), ellipsoid([0, 0.18, 0.58], [0.12, 0.055, 0.075], C.cream), ellipsoid([0, 0.23, 0.625], [0.047, 0.036, 0.037], C.red), rbox(-0.16, -0.12, 0.43, 0.16, 0.15, 0.48, 0.06, p.scarf ?? C.red), box(0.075, 0.125, 0.28, 0.14, 0.16, 0.46, p.scarf ?? C.red));
    return parts;
  },
});

export const CHRISTMAS = [christmasTree, fireplace, christmasSofa, cookieTable, snowWindow, wreath, christmasRug, gift, longGift, snowGlobe, treeCake, cocoa, reindeer];
