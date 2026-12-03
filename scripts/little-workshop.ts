/**
 * LITTLE WORKSHOP｜小小家具工房 — the STAGE 3 acceptance series.
 *
 * Produces a structured furniture pack the same way an external agent would:
 * `public/packs/little-workshop/furniture.json` + 2x PNGs, which are then validated
 * (`npm run furniture:validate`) and imported through the FURNITURE LAB import.
 * The art is authored with the built-in iso toolkit (src/art/iso3d.ts) so it shares the
 * room's shading, proportions and no-outline style; every rotation is a real new view.
 *
 *   npm run pack:little-workshop
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import {
  archShape, ball, box, circ3, cyl, flat, lathe, ngon, prismY, rbox, renderPrims, roundRect, scalePrims, tube,
  type Decal, type P3, type Prim,
} from '../src/art/iso3d';
import { lighten, rgba, shade } from '../src/art/color';
import { PACK_FORMAT_VERSION, PACK_KIND } from '../src/lab/brief';
import { shelfVolumes } from '../src/lab/spatial';
import type { FurnitureDefinition, Rotation } from '../src/model/types';

const OUT = resolve('public/packs/little-workshop');
const SERIES = 'little-workshop';
const K = 2; // 2x art, scale 0.5
const T = Date.UTC(2026, 11, 3, 4);

/** Warm candy palette shared with MY FIRST ROOM (same woods and creams), plus soda / berry accents. */
const C = {
  wood: '#dba75c', woodMid: '#bd783e', woodDark: '#754d35',
  cream: '#fff4de', white: '#fbf8f2', sponge: '#f6d58e', jam: '#e8574f', berry: '#e8574f', berryDark: '#c23b3f',
  pink: '#f4a7b9', rose: '#ee8eae', mint: '#8fd4b5', soda: '#7fd08f', sky: '#bfe3f6', butter: '#f5cc55', lilac: '#c9b5e6',
  leaf: '#64b65a', choco: '#8a5a3c', glass: '#cfeaf5',
};

interface Item {
  slug: string;
  def: Omit<FurnitureDefinition, 'art' | 'variants' | 'schemaVersion' | 'collectionId' | 'createdAt' | 'updatedAt' | 'animation' | 'interactionPoints'>
    & { animation?: null };
  /** One model per variant (first = default). */
  variants: Array<{ id: string; name: string; swatch: string; model: () => Prim[] }>;
  /** Rotations drawn; others listed in `mirror` reuse a drawn one flipped. */
  draw: Rotation[];
  mirror?: Partial<Record<Rotation, Rotation>>;
  joined?: boolean;
  artScale?: number;
}

// ------------------------------------------------------------------ models
const foot = (x: number, y: number, color: string): Prim => rbox(x - 0.055, y - 0.055, 0, x + 0.055, y + 0.055, 0.1, 0.025, color);
const plate = (r: number, color = C.white): Prim => lathe(0, 0, 0, [[0, r * 0.62], [0.015, r * 0.95], [0.028, r]], color, { top: lighten(color, 0.3) });
const strawberry = (x: number, y: number, z: number, r: number): Prim[] => [
  ball(x, y, z, r, C.berry),
  ball(x - r * 0.25, y + r * 0.3, z + r * 0.35, r * 0.18, lighten(C.berry, 0.35)),
  tube([[x, y, z + r * 0.85], [x + r * 0.2, y, z + r * 1.3]], C.leaf, 1.4),
];

/** Bed shaped like a slice of strawberry shortcake: sponge + jam layers, cream mattress, berry headboard. */
function cakeBed(frost: string, sponge: string, jam: string) {
  return (): Prim[] => {
    const hw = 0.48;
    const dots: Decal[] = [];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) {
      const x = -0.3 + i * 0.3 + (j % 2) * 0.15;
      if (x > 0.38) continue;
      dots.push({ pts: circ3([x, -0.05 + j * 0.25, 0.611], [1, 0, 0], [0, 1, 0], 0.035, 10), fill: lighten(C.pink, 0.45), normal: [0, 0, 1] });
    }
    const prims: Prim[] = [
      ...[[-0.38, -0.82], [0.38, -0.82], [-0.38, 0.82], [0.38, 0.82]].map(([x, y]) => foot(x, y, C.woodDark)),
      // sponge base with a jam stripe (the "cake" layers seen from the side)
      rbox(-hw, -0.92, 0.1, hw, 0.92, 0.42, 0.12, sponge, {
        top: lighten(sponge, 0.1),
        decals: [
          { pts: [[-hw + 0.01, 0.921, 0.24], [hw - 0.01, 0.921, 0.24], [hw - 0.01, 0.921, 0.29], [-hw + 0.01, 0.921, 0.29]], fill: jam, normal: [0, 1, 0], tone: true },
          { pts: [[hw + 0.001, -0.8, 0.24], [hw + 0.001, 0.8, 0.24], [hw + 0.001, 0.8, 0.29], [hw + 0.001, -0.8, 0.29]], fill: jam, normal: [1, 0, 0], tone: true },
          { pts: [[-hw - 0.001, 0.8, 0.24], [-hw - 0.001, -0.8, 0.24], [-hw - 0.001, -0.8, 0.29], [-hw - 0.001, 0.8, 0.29]], fill: jam, normal: [-1, 0, 0], tone: true },
        ],
      }),
      // whipped cream mattress, a thick frosting duvet
      rbox(-hw + 0.02, -0.9, 0.42, hw - 0.02, 0.9, 0.5, 0.1, C.white, { top: C.white }),
      rbox(-hw + 0.01, -0.18, 0.5, hw - 0.01, 0.91, 0.61, 0.1, frost, { top: lighten(frost, 0.12), seg: 6, decals: dots }),
      rbox(-hw + 0.01, -0.3, 0.5, hw - 0.01, -0.12, 0.63, 0.06, lighten(frost, 0.4)),
      rbox(-0.36, -0.84, 0.5, 0.36, -0.44, 0.69, 0.15, C.cream, { seg: 6 }),
      // headboard: a cream wall topped with whipped swirls and berries
      prismY(roundRect(-hw, 0.1, hw, 0.95, 0.2, 8), -1.0, -0.9, C.cream, {
        decals: [{ pts: roundRect(-hw + 0.1, 0.38, hw - 0.1, 0.48, 0.05, 4).map(([x, z]): P3 => [x, -0.899, z]), fill: jam }],
      }),
    ];
    for (const x of [-0.3, 0, 0.3]) {
      prims.push(ball(x, -0.95, 0.98, 0.085, C.white));
      prims.push(...strawberry(x, -0.95, 1.08, 0.065));
    }
    return prims;
  };
}

/** Round-backed retro armchair with piped edges. */
function armchair(fab: string) {
  return (): Prim[] => {
    const pipe = lighten(fab, 0.28);
    return [
      foot(-0.33, -0.3, C.wood), foot(0.33, -0.3, C.wood), foot(-0.33, 0.3, C.wood), foot(0.33, 0.3, C.wood),
      rbox(-0.44, -0.42, 0.08, 0.44, 0.44, 0.3, 0.2, shade(fab, 0.05), { decals: [] }),
      prismY(archShape(-0.44, 0.44, 0.28, 1.0, 22), -0.42, -0.2, fab, {
        decals: [{ pts: archShape(-0.36, 0.36, 0.5, 0.92, 18).map(([x, z]): P3 => [x, -0.199, z]), fill: lighten(fab, 0.1), normal: [0, 1, 0], tone: true }],
      }),
      rbox(-0.27, -0.2, 0.3, 0.27, 0.42, 0.48, 0.16, lighten(fab, 0.08), { seg: 6, top: lighten(fab, 0.14) }),
      rbox(-0.44, -0.32, 0.24, -0.26, 0.44, 0.66, 0.09, fab, { top: pipe, seg: 6 }),
      rbox(0.26, -0.32, 0.24, 0.44, 0.44, 0.66, 0.09, fab, { top: pipe, seg: 6 }),
      ball(0, -0.205, 0.78, 0.035, pipe),
    ];
  };
}

/** Two-tier wooden display shelf (1 x 0.5): open front, back panel, two side panels. */
function displayShelf(wood: string) {
  return (): Prim[] => {
    const dark = shade(wood, 0.18);
    const w = 0.5, d = 0.25, t = 0.0625;
    return [
      box(-w, -d, 0, w, -d + t, 1.2, dark), // back
      box(-w, -d, 0, -w + t, d, 1.2, wood), // sides
      box(w - t, -d, 0, w, d, 1.2, wood),
      box(-w + t, -d + t, 0.0, w - t, d, 0.08, dark), // plinth
      box(-w + t, -d + t, 0.5, w - t, d, 0.56, wood, { top: lighten(wood, 0.16) }), // middle shelf
      rbox(-w - 0.02, -d - 0.01, 1.14, w + 0.02, d + 0.02, 1.2, 0.03, wood, { top: lighten(wood, 0.18) }), // top
      // scalloped valance under the top
      prismY([[-w + t, 1.02], [w - t, 1.02], [w - t, 1.14], [-w + t, 1.14]], d - 0.03, d, lighten(C.pink, 0.15), {
        decals: [-0.3, -0.1, 0.1, 0.3].map((x): Decal => ({ pts: circ3([x, d + 0.001, 1.03], [1, 0, 0], [0, 0, 1], 0.09, 12, 0.05), fill: lighten(C.pink, 0.15), normal: [0, 1, 0], tone: true })),
      }),
    ];
  };
}

/** Pedestal table with a scalloped cream top (0.75 x 0.75). */
function roundTable(top: string) {
  return (): Prim[] => {
    const scallop = ngon(0, 0, 0.36, 24).map(([x, y], i): [number, number] => {
      const r = i % 2 ? 1 : 0.95;
      return [x * r, y * r];
    });
    return [
      lathe(0, 0, 0, [[0, 0.22], [0.04, 0.22], [0.08, 0.12]], C.woodDark),
      cyl(0, 0, 0.08, 0.46, 0.06, C.wood),
      lathe(0, 0, 0.46, [[0, 0.28], [0.03, 0.34], [0.06, 0.36]], shade(top, 0.08)),
      { ...rbox(-0.36, -0.36, 0.5, 0.36, 0.36, 0.55, 0.36, top, { seg: 8, top: lighten(top, 0.1) }),
        decals: [{ pts: scallop.map(([x, y]): P3 => [x * 0.8, y * 0.8, 0.551]), fill: lighten(top, 0.2), normal: [0, 0, 1] }] } as Prim,
    ];
  };
}

/** Cream soda: tall glass, green soda, vanilla scoop, cherry. */
function creamSoda(drink: string) {
  return (): Prim[] => [
    plate(0.11, C.white),
    lathe(0, 0, 0.02, [[0, 0.055], [0.02, 0.045], [0.04, 0.03]], C.glass, { opacity: 0.7 }),
    lathe(0, 0, 0.06, [[0, 0.05], [0.2, 0.075], [0.22, 0.078]], C.glass, { open: true, inner: lighten(drink, 0.2), liquid: { color: drink, depth: 0.04 }, opacity: 0.85 }),
    ball(0, 0, 0.3, 0.07, C.white),
    ball(0.02, 0.02, 0.37, 0.025, C.berryDark),
    tube([[0.02, 0.02, 0.39], [0.04, 0.0, 0.43]], C.leaf, 1.2),
    tube([[-0.04, 0.02, 0.2], [-0.06, 0.03, 0.42]], C.rose, 2.4),
  ];
}

/** Strawberry pudding with cream and a berry on top. */
function pudding(body: string, sauce: string) {
  return (): Prim[] => [
    plate(0.17, C.white),
    lathe(0, 0, 0.028, [[0, 0.125], [0.12, 0.1], [0.15, 0.085]], body, { top: sauce, bands: [{ z0: 0.118, z1: 0.15, color: shade(sauce, 0.05) }] }),
    ball(0, 0, 0.2, 0.05, C.white),
    ...strawberry(0.01, 0.015, 0.255, 0.03),
  ];
}

/** Small arched window with a flower box (wall item, 0.75 wide). */
function smallWindow(frame: string, flowers: string) {
  return (): Prim[] => {
    const yb = -0.0625, yf = -0.015, gy = yf + 0.002;
    const glass = archShape(-0.26, 0.26, 0.14, 0.78, 16);
    const pane = (pts: Array<[number, number]>): P3[] => pts.map(([x, z]): P3 => [x, gy, z]);
    return [
      // solid arched frame slab; glass and muntins are painted on its front face
      prismY(archShape(-0.33, 0.33, 0.06, 0.86, 18), yb, yf, frame, {
        top: lighten(frame, 0.15),
        decals: [
          { pts: pane(glass), fill: C.sky, normal: [0, 1, 0] },
          { pts: pane([[-0.2, 0.3], [-0.09, 0.6], [-0.04, 0.6], [-0.15, 0.3]]), fill: rgba('#ffffff', 0.65), normal: [0, 1, 0] },
          { pts: pane([[-0.018, 0.14], [0.018, 0.14], [0.018, 0.78], [-0.018, 0.78]]), fill: frame, normal: [0, 1, 0], tone: true },
          { pts: pane([[-0.26, 0.43], [0.26, 0.43], [0.26, 0.465], [-0.26, 0.465]]), fill: frame, normal: [0, 1, 0], tone: true },
        ],
      }),
      rbox(-0.36, yb, 0.0, 0.36, 0.08, 0.08, 0.02, frame, { top: lighten(frame, 0.2) }),
      // flower box
      box(-0.3, 0.0, -0.12, 0.3, 0.12, 0.0, C.woodMid, { top: C.woodDark }),
      ...[-0.2, -0.07, 0.07, 0.2].flatMap((x, i): Prim[] => [ball(x, 0.06, 0.04, 0.05, C.leaf), ball(x + 0.02, 0.07, 0.08, 0.035, i % 2 ? flowers : C.white)]),
    ];
  };
}

/** Clear glass plate: a thin translucent sheet that floats and carries things. */
function glassPlate(tint: string) {
  return (): Prim[] => {
    const decals: Decal[] = [
      { pts: [[-0.38, -0.45, 0.126], [-0.2, -0.45, 0.126], [-0.45, -0.2, 0.126], [-0.45, -0.38, 0.126]], fill: rgba('#ffffff', 0.8), normal: [0, 0, 1] },
      { pts: [[-0.1, -0.45, 0.126], [-0.03, -0.45, 0.126], [-0.45, -0.03, 0.126], [-0.45, -0.1, 0.126]], fill: rgba('#ffffff', 0.7), normal: [0, 0, 1] },
    ];
    return [box(-0.5, -0.5, 0, 0.5, 0.5, 0.125, tint, { decals, opacity: 0.45, top: lighten(tint, 0.25) })];
  };
}

/** Puffy five-pointed star that floats in the air (spatial decoration). */
function floatingStar(color: string) {
  return (): Prim[] => {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + (i / 10) * Math.PI * 2;
      const r = i % 2 ? 0.1 : 0.23;
      pts.push([Math.cos(a) * r, 0.25 + Math.sin(a) * r]);
    }
    // convex pieces: one pentagon core + five triangle tips (prismY needs convex polygons)
    const core = pts.filter((_, i) => i % 2 === 1);
    const tips = [0, 2, 4, 6, 8].map((i) => [pts[(i + 9) % 10], pts[i], pts[(i + 1) % 10]]);
    const y0 = -0.05, y1 = 0.05;
    return [
      prismY(core, y0, y1, color, { top: lighten(color, 0.12) }),
      ...tips.map((t) => prismY(t, y0, y1, color, { top: lighten(color, 0.12) })),
      { ...ball(-0.05, 0.051, 0.29, 0.018, C.woodDark) }, { ...ball(0.05, 0.051, 0.29, 0.018, C.woodDark) },
      { kind: 'stroke', pts: [[-0.04, 0.052, 0.23], [0, 0.052, 0.215], [0.04, 0.052, 0.23]], color: C.woodDark, width: 1.4, decals: [], layer: 1 } as Prim,
    ];
  };
}

/** Round rug with a flower medallion (2 x 2). */
function patternRug(base: string, trim: string, petal: string) {
  return (): Prim[] => {
    const z = 0.031;
    const ring = (r: number, n = 40): P3[] => ngon(0, 0, r, n).map(([x, y]): P3 => [x, y, z]);
    const decals: Decal[] = [
      { pts: ring(0.9), fill: trim, normal: [0, 0, 1] },
      { pts: ring(0.82), fill: base, normal: [0, 0, 1] },
    ];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      decals.push({ pts: circ3([Math.cos(a) * 0.66, Math.sin(a) * 0.66, z], [1, 0, 0], [0, 1, 0], 0.06, 10), fill: i % 2 ? petal : C.white, normal: [0, 0, 1] });
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      decals.push({ pts: circ3([Math.cos(a) * 0.2, Math.sin(a) * 0.2, z], [Math.cos(a), Math.sin(a), 0], [-Math.sin(a), Math.cos(a), 0], 0.16, 14, 0.09), fill: petal, normal: [0, 0, 1] });
    }
    decals.push({ pts: ring(0.1, 16), fill: C.butter, normal: [0, 0, 1] });
    return [rbox(-0.95, -0.95, 0, 0.95, 0.95, 0.03, 0.95, base, { seg: 12, top: base, decals })];
  };
}

// ------------------------------------------------------------------ series
const full = (w: number, d: number) => ({ x0: 0, y0: 0, x1: w, y1: d });
const ITEMS: Item[] = [
  {
    slug: 'strawberry-cake-bed', draw: [0, 1, 2, 3], joined: true,
    def: { id: `${SERIES}.strawberry-cake-bed`, name: '草莓蛋糕床', category: 'bed', tags: ['床', '甜點'], description: '一片草莓鮮奶油蛋糕造型的單人床。',
      footprint: { w: 1, d: 2 }, height: 1.15, availableRotations: [0, 1, 2, 3], placementType: 'floor', collisionType: 'solid', stackTags: [],
      surfaces: [{ id: 'top', name: '床面', rect: { x0: 0.06, y0: 0.14, x1: 0.94, y1: 1.86 }, z: 0.61, accepts: ['soft'] }],
      // cake body up to the mattress, headboard along the back: the bed top stays open
      collisionVolumes: [{ x0: 0, y0: 0, z0: 0, x1: 1, y1: 2, z1: 0.61 }, { x0: 0, y0: 0, z0: 0.61, x1: 1, y1: 0.125, z1: 1.15 }] },
    variants: [
      { id: 'strawberry', name: '草莓', swatch: C.pink, model: cakeBed(C.pink, C.sponge, C.jam) },
      { id: 'chocolate', name: '巧克力', swatch: C.choco, model: cakeBed('#d9a382', '#a8714c', '#5e3523') },
    ],
  },
  {
    slug: 'cream-armchair', draw: [0, 1, 2, 3], joined: true,
    def: { id: `${SERIES}.cream-armchair`, name: '復古奶油沙發', category: 'sofa', tags: ['沙發', '椅子'],
      footprint: { w: 1, d: 1 }, height: 1, availableRotations: [0, 1, 2, 3], placementType: 'floor', collisionType: 'solid', stackTags: [],
      surfaces: [{ id: 'seat', name: '座墊', rect: { x0: 0.25, y0: 0.32, x1: 0.75, y1: 0.9 }, z: 0.48, accepts: ['soft'] }],
      collisionVolumes: [
        { x0: 0, y0: 0, z0: 0, x1: 1, y1: 1, z1: 0.48 },
        { x0: 0, y0: 0, z0: 0.48, x1: 1, y1: 0.3, z1: 1 },
        { x0: 0, y0: 0.3, z0: 0.48, x1: 0.25, y1: 1, z1: 0.66 },
        { x0: 0.75, y0: 0.3, z0: 0.48, x1: 1, y1: 1, z1: 0.66 },
      ] },
    variants: [
      { id: 'cream', name: '奶油', swatch: '#f3dfb8', model: armchair('#f3dfb8') },
      { id: 'mint', name: '薄荷', swatch: C.mint, model: armchair(C.mint) },
    ],
  },
  {
    slug: 'display-shelf', draw: [0, 1, 2, 3],
    def: { id: `${SERIES}.display-shelf`, name: '雙層展示架', category: 'storage', tags: ['收納', '層架', '木製'],
      footprint: { w: 1, d: 0.5 }, height: 1.2, availableRotations: [0, 1, 2, 3], placementType: 'floor', collisionType: 'solid', stackTags: [],
      surfaces: [
        { id: 'middle', name: '下層', rect: { x0: 0.125, y0: 0.125, x1: 0.875, y1: 0.5 }, z: 0.56, accepts: ['small', 'appliance', 'soft'] },
        { id: 'top', name: '頂層', rect: { x0: 0.125, y0: 0.125, x1: 0.875, y1: 0.5 }, z: 1.2, accepts: ['small', 'appliance', 'soft'] },
      ] },
    variants: [{ id: 'oak', name: '原木', swatch: C.wood, model: displayShelf(C.wood) }],
  },
  {
    slug: 'scallop-table', draw: [0], mirror: { 1: 0 },
    def: { id: `${SERIES}.scallop-table`, name: '花邊小圓桌', category: 'table', tags: ['桌子'],
      footprint: { w: 0.75, d: 0.75 }, height: 0.55, availableRotations: [0, 1], placementType: 'floor', collisionType: 'solid', stackTags: [],
      surfaces: [{ id: 'top', name: '桌面', rect: { x0: 0.125, y0: 0.125, x1: 0.625, y1: 0.625 }, z: 0.55, accepts: ['small', 'appliance', 'soft'] }] },
    variants: [{ id: 'cream', name: '奶油', swatch: C.cream, model: roundTable('#fdf1de') }],
  },
  {
    slug: 'cream-soda', draw: [0], artScale: 1.35,
    def: { id: `${SERIES}.cream-soda`, name: '奶油蘇打', category: 'food', tags: ['飲料', '甜點'],
      footprint: { w: 0.25, d: 0.25 }, height: 0.59, availableRotations: [0], placementType: 'floor', collisionType: 'solid', stackTags: ['small'], surfaces: [] },
    variants: [
      { id: 'melon', name: '哈密瓜', swatch: C.soda, model: creamSoda(C.soda) },
      { id: 'blue', name: '藍色夏威夷', swatch: '#7cc4f0', model: creamSoda('#7cc4f0') },
    ],
  },
  {
    slug: 'strawberry-pudding', draw: [0], artScale: 1.35,
    def: { id: `${SERIES}.strawberry-pudding`, name: '草莓布丁', category: 'food', tags: ['甜點'],
      footprint: { w: 0.375, d: 0.375 }, height: 0.41, availableRotations: [0], placementType: 'floor', collisionType: 'solid', stackTags: ['small'], surfaces: [] },
    variants: [{ id: 'strawberry', name: '草莓', swatch: C.pink, model: pudding('#f7b8c6', C.berryDark) }],
  },
  {
    slug: 'small-window', draw: [0, 1], joined: false,
    def: { id: `${SERIES}.small-window`, name: '拱形小窗', category: 'wall', tags: ['壁掛', '窗'],
      footprint: { w: 0.75, d: 0.125 }, height: 0.875, availableRotations: [0, 1], placementType: 'wall', collisionType: 'solid', stackTags: [], surfaces: [],
      wallElevation: 1 },
    variants: [
      { id: 'white', name: '白框', swatch: C.white, model: smallWindow(C.white, C.rose) },
      { id: 'wood', name: '木框', swatch: C.wood, model: smallWindow(C.wood, C.butter) },
    ],
  },
  {
    slug: 'glass-plate', draw: [0],
    def: { id: `${SERIES}.glass-plate`, name: '透明玻璃薄板', category: 'block', tags: ['積木', '薄板', '玻璃'],
      footprint: { w: 1, d: 1 }, height: 0.125, availableRotations: [0], placementType: 'floor', collisionType: 'solid', stackTags: [],
      surfaces: [{ id: 'top', kind: 'ground', rect: full(1, 1), z: 0.125, accepts: [] }],
      placementModes: ['spatial'], collisionVolumes: [{ ...full(1, 1), z0: 0, z1: 0.125 }], walkableSurfaces: [{ id: 'top', rect: full(1, 1), z: 0.125 }],
      standable: true, jumpable: true, shadow: false },
    variants: [
      { id: 'clear', name: '透明', swatch: '#cfeaf5', model: glassPlate('#cfeaf5') },
      { id: 'rose', name: '粉紅', swatch: '#f6c4d2', model: glassPlate('#f6c4d2') },
    ],
  },
  {
    slug: 'floating-star', draw: [0, 1], mirror: { 2: 0, 3: 1 },
    def: { id: `${SERIES}.floating-star`, name: '懸空星星', category: 'small', tags: ['裝飾', '星星'],
      footprint: { w: 0.5, d: 0.25 }, height: 0.5, availableRotations: [0, 1, 2, 3], placementType: 'floor', collisionType: 'solid', stackTags: [], surfaces: [],
      placementModes: ['spatial'], shadow: false },
    variants: [
      { id: 'butter', name: '奶油黃', swatch: C.butter, model: floatingStar(C.butter) },
      { id: 'lilac', name: '紫丁香', swatch: C.lilac, model: floatingStar(C.lilac) },
    ],
  },
  {
    slug: 'flower-rug', draw: [0],
    def: { id: `${SERIES}.flower-rug`, name: '花朵圓地毯', category: 'rug', tags: ['地毯'],
      footprint: { w: 2, d: 2 }, height: 0.03, availableRotations: [0], placementType: 'rug', collisionType: 'rug', stackTags: [], surfaces: [] },
    variants: [
      { id: 'pink', name: '粉紅', swatch: C.pink, model: patternRug('#fbe3e6', C.rose, C.pink) },
      { id: 'mint', name: '薄荷', swatch: C.mint, model: patternRug('#dff3ea', '#5fb596', C.mint) },
    ],
  },
];

// ------------------------------------------------------------------ materials (flat tiles)
function tileFloorSvg(n: number) {
  const h = n / 2;
  const diamond = (cx: number, cy: number, r: number, fill: string) => `<polygon points="${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}" fill="${fill}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="0 0 ${n} ${n}">`
    + `<rect width="${n}" height="${n}" fill="#f7efe2"/>`
    + `<rect x="0" y="0" width="${h}" height="${h}" fill="#fbe4e4"/><rect x="${h}" y="${h}" width="${h}" height="${h}" fill="#fbe4e4"/>`
    + `<g fill="none" stroke="#ead9c4" stroke-width="${n / 64}"><rect x="0" y="0" width="${n}" height="${n}"/><path d="M${h} 0V${n}M0 ${h}H${n}"/></g>`
    + diamond(h, h, n * 0.09, '#f4a7b9') + diamond(0, 0, n * 0.09, '#8fd4b5') + diamond(n, 0, n * 0.09, '#8fd4b5') + diamond(0, n, n * 0.09, '#8fd4b5') + diamond(n, n, n * 0.09, '#8fd4b5')
    + `</svg>`;
}
function stripeWallSvg(w: number, hgt: number) {
  const s = w / 8;
  let body = `<rect width="${w}" height="${hgt}" fill="#fff4e6"/>`;
  for (let i = 0; i < 8; i += 2) body += `<rect x="${i * s}" y="0" width="${s}" height="${hgt}" fill="#fbd9df"/>`;
  for (let i = 0; i < 8; i += 2) body += `<rect x="${i * s + s - s * 0.12}" y="0" width="${s * 0.12}" height="${hgt}" fill="#f4a7b9"/>`;
  for (let i = 1; i < 8; i += 2) for (let j = 0; j < 4; j++) body += `<circle cx="${i * s + s / 2}" cy="${(j + 0.5) * (hgt / 4) + ((i - 1) % 4 ? hgt / 8 : 0)}" r="${s * 0.12}" fill="#f5cc55"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hgt}" viewBox="0 0 ${w} ${hgt}">${body}</svg>`;
}

// ------------------------------------------------------------------ build
const png = (svg: string, zoom = 1) => new Resvg(svg, { fitTo: { mode: 'zoom', value: zoom } }).render().asPng();

rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/images`, { recursive: true });

const furniture: unknown[] = [];
for (const it of ITEMS) {
  const viewsFor = (vi: number) => {
    const v = it.variants[vi];
    const views: Record<string, unknown> = {};
    for (const r of it.draw) {
      const prims = it.artScale ? scalePrims(v.model(), it.artScale) : v.model();
      const art = renderPrims(prims, r, 3, it.joined);
      const file = `images/${it.slug}${vi ? `-${v.id}` : ''}-r${r}.png`;
      writeFileSync(`${OUT}/${file}`, png(art.svg, K));
      views[r] = { file, anchor: { x: Math.round(art.anchorX * K), y: Math.round(art.anchorY * K) }, scale: 1 / K };
    }
    for (const [r, src] of Object.entries(it.mirror ?? {})) {
      const s = views[src as unknown as number] as { anchor: { x: number; y: number } };
      // mirrored views reuse the source picture flipped: the anchor is mirrored inside the image by the engine
      views[r] = { mirrorOf: src, anchor: s.anchor, scale: 1 / K };
    }
    return views;
  };
  const def = {
    ...it.def,
    schemaVersion: 2, collectionId: SERIES,
    art: { kind: 'image', views: viewsFor(0) },
    variants: it.variants.map((v, i) => ({ id: v.id, name: v.name, swatch: v.swatch, params: {}, ...(i ? { views: viewsFor(i) } : {}) })),
    creator: 'POCKET ROOMS', source: 'LITTLE WORKSHOP 驗收系列（原創，scripts/little-workshop.ts）',
    createdAt: T, updatedAt: T,
  } as Record<string, unknown>;
  // multi-level storage: planks + panels so the lower shelf stays reachable
  if (it.slug === 'display-shelf') def.collisionVolumes = shelfVolumes(def as unknown as FurnitureDefinition);
  furniture.push(def);
}

writeFileSync(`${OUT}/images/tile-floor.png`, png(tileFloorSvg(256)));
writeFileSync(`${OUT}/images/stripe-wallpaper.png`, png(stripeWallSvg(256, 512)));
const materials = [
  { id: `${SERIES}.tile-floor`, kind: 'floor', name: '草莓磁磚地板', swatch: '#fbe4e4', custom: true, schemaVersion: 2, file: 'images/tile-floor.png', repeat: 1, mode: 'flat', collectionId: SERIES, tags: ['磁磚'], createdAt: T, updatedAt: T },
  { id: `${SERIES}.stripe-wallpaper`, kind: 'wallpaper', name: '糖果條紋壁紙', swatch: '#fbd9df', custom: true, schemaVersion: 2, file: 'images/stripe-wallpaper.png', repeat: 1, mode: 'flat', fit: 'repeat', collectionId: SERIES, tags: ['條紋'], createdAt: T, updatedAt: T },
];

const pack = {
  kind: PACK_KIND, formatVersion: PACK_FORMAT_VERSION,
  collections: [{ id: SERIES, name: '小小家具工房', color: '#f4a7b9' }],
  furniture, materials,
};
writeFileSync(`${OUT}/furniture.json`, JSON.stringify(pack, null, 2));
console.log(`little-workshop: ${furniture.length} furniture, ${materials.length} materials -> ${OUT}`);
