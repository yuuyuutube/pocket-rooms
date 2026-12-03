/**
 * Sample BLUEPRINTS (STAGE 4.4 §9.12). Built from built-in furniture only, so they work in every
 * world. Each sample is laid out as plain room instances and captured with the same
 * `captureBlueprint` the player uses, so samples follow exactly the same data rules.
 * Samples are read-only: editing one saves a new blueprint of the player's own.
 */
import { captureBlueprint, type BlueprintCatalog } from '../engine/blueprint';
import { addInstances, createRoom } from '../model/room';
import type { Blueprint, BlueprintCategory, BlueprintOrigin } from '../model/blueprint';
import type { FurnitureInstance, Rotation } from '../model/types';
import { MY_FIRST_ROOM } from './furniture/my-first-room';
import { BLOCK_STUDIO } from './furniture/block-studio';

export const SAMPLE_PREFIX = 'sample-';
export const isSampleBlueprint = (id: string) => id.startsWith(SAMPLE_PREFIX);

type Inst = FurnitureInstance;
const free = (id: string, furnitureId: string, x: number, y: number, z = 0, variant?: string, rotation: Rotation = 0): Inst => ({
  instanceId: id, furnitureId, rotation, position: { x, y, z }, ...(variant ? { variant } : {}),
});
const on = (id: string, parent: string, furnitureId: string, lx: number, ly: number, variant?: string, surfaceId = 'top', rotation: Rotation = 0): Inst => ({
  instanceId: id, furnitureId, rotation, position: { x: 0, y: 0, z: 0 }, parentInstanceId: parent, surfaceId, localPosition: { x: lx, y: ly }, ...(variant ? { variant } : {}),
});

interface SampleSpec {
  id: string;
  name: string;
  category: BlueprintCategory;
  tags: string[];
  description: string;
  origin?: BlueprintOrigin;
  camera?: { zoom: number };
  items: Inst[];
}

const SPECS: SampleSpec[] = [
  {
    id: 'floating-stairs', name: '懸浮薄板階梯', category: 'stairs', tags: ['薄板', '懸空', '階梯'],
    description: '六片薄板一階一階往後上方浮，每階高 0.5。',
    // climbing away from the viewer: going forward one tile would cancel 0.5 height on screen and look flat
    items: [0, 1, 2, 3, 4, 5].map((i) => free(`s${i}`, 'blk-plate', 5 - i, 0, 0.5 * (i + 1), i % 2 ? 'peach' : 'butter')),
  },
  {
    id: 'display-shelf', name: '多層展示架', category: 'shop', tags: ['展示', '層架', '店鋪'],
    description: '兩根柱子夾著三層長薄板，每層擺著小物。',
    items: [
      free('p1', 'blk-pillar', 0, 0, 0, 'maple'),
      free('p2', 'blk-pillar', 3, 0, 0, 'maple'),
      free('a', 'blk-long-plate', 1, 0, 0.25, 'milk'),
      free('b', 'blk-long-plate', 1, 0, 1, 'milk'),
      free('c', 'blk-long-plate', 1, 0, 1.75, 'milk'),
      on('a1', 'a', 'mfr-small-plant', 0.5, 0.5, 'pink'),
      on('a2', 'a', 'mfr-coffee-cup', 1.5, 0.5, 'mint'),
      on('b1', 'b', 'mfr-book-stack', 0.5, 0.5),
      on('b2', 'b', 'mfr-strawberry-cake', 1.5, 0.5),
      on('c1', 'c', 'mfr-alarm-clock', 0.5, 0.5, 'butter'),
      on('c2', 'c', 'mfr-pudding', 1.5, 0.5),
    ],
  },
  {
    id: 'bunk-bed', name: '自製雙層床', category: 'furniture-set', tags: ['床', '臥室', '雙層'],
    description: '下層一張雙人床，上層平台再放一張，旁邊兩根柱子撐著。',
    items: [
      free('low', 'mfr-double-bed', 1, 0, 0),
      free('deck', 'blk-big-plate', 1, 0, 1.25, 'maple'),
      on('up', 'deck', 'mfr-double-bed', 1, 1),
      free('post1', 'blk-pillar', 3, 0, 0, 'maple'),
      free('post2', 'blk-pillar', 3, 1, 0, 'maple'),
      free('step1', 'blk-plate', 0, 1, 0.5, 'maple'),
      free('step2', 'blk-plate', 0, 0, 1, 'maple'),
    ],
  },
  {
    id: 'cafe-set', name: '咖啡廳桌椅組', category: 'furniture-set', tags: ['咖啡廳', '桌椅', '甜點'],
    description: '圓桌、兩張椅子，桌上有咖啡、蛋糕和小盆栽。',
    origin: { kind: 'center' },
    items: [
      free('t', 'mfr-round-table', 1, 1, 0, 'white'),
      free('c1', 'mfr-dining-chair', 1, 0, 0, 'oak-pink', 0),
      free('c2', 'mfr-dining-chair', 1, 2, 0, 'oak-pink', 2),
      on('cup1', 't', 'mfr-coffee-cup', 0.3125, 0.3125, 'white'),
      on('cup2', 't', 'mfr-coffee-cup', 0.6875, 0.6875, 'pink'),
      on('cake', 't', 'mfr-strawberry-cake', 0.6875, 0.3125),
      on('pot', 't', 'mfr-small-plant', 0.3125, 0.6875, 'white'),
    ],
  },
  {
    id: 'sky-garden', name: '空中花園', category: 'sky', tags: ['懸空', '植物', '平台'],
    description: '兩片大薄板浮在空中種滿植物，旁邊有薄板階梯走上去。',
    items: [
      free('d1', 'blk-big-plate', 0, 0, 1.5, 'mint'),
      free('d2', 'blk-big-plate', 2, 0, 1.5, 'mint'),
      on('tree', 'd1', 'mfr-big-plant', 0.5, 0.5, 'terracotta'),
      on('pl1', 'd1', 'mfr-small-plant', 1.5, 1.5, 'pink'),
      on('pl2', 'd2', 'mfr-small-plant', 0.5, 1.5, 'sky'),
      on('vase', 'd2', 'mfr-vase', 1.5, 0.5, 'rose'),
      on('tree2', 'd2', 'mfr-big-plant', 0.5, 0.5, 'white'),
      free('s1', 'blk-plate', 3, 2, 0.375, 'maple'),
      free('s2', 'blk-plate', 2, 2, 0.75, 'maple'),
      free('s3', 'blk-plate', 1, 2, 1.125, 'maple'),
    ],
  },
  {
    // (x, y, z) and (x+1, y+1, z+1) land on the same screen spot: different heights, one picture
    id: 'illusion-loop', name: '不可能的方塊環', category: 'illusion', tags: ['錯視', '方塊'],
    description: '從預設視角看是一圈首尾相接的方塊，其實高度全都不同。請不要旋轉視角。',
    camera: { zoom: 1 },
    items: [
      ...[0, 1, 2, 3].map((i) => free(`a${i}`, 'blk-cube', i, 0, 0, 'sky')),
      ...[1, 2, 3].map((i) => free(`b${i}`, 'blk-cube', 3, i, 0, 'butter')),
      ...[1, 2].map((i) => free(`c${i}`, 'blk-cube', 3, 3, i, 'coral')),
      free('d', 'blk-cube', 2, 3, 2, 'mint'),
    ],
  },
];

let cache: Blueprint[] | undefined;

/** The six samples (built once). */
export function sampleBlueprints(): Blueprint[] {
  if (cache) return cache;
  const defs = new Map([...MY_FIRST_ROOM, ...BLOCK_STUDIO].map((d) => [d.id, d]));
  const catalog: BlueprintCatalog = { get: (id) => defs.get(id), isBuiltIn: (id) => defs.has(id) };
  cache = SPECS.map((s) => {
    const room = addInstances(createRoom('sample', 32, 32), s.items);
    const r = captureBlueprint(room, catalog, s.items.map((i) => i.instanceId), {
      id: SAMPLE_PREFIX + s.id, name: s.name, category: s.category, tags: s.tags, description: s.description, origin: s.origin, now: 0,
    });
    if (!r.ok) throw new Error(`sample blueprint ${s.id}: ${r.reason}`);
    return s.camera ? { ...r.blueprint, camera: s.camera } : r.blueprint;
  });
  return cache;
}
