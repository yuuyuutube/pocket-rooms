/**
 * Lab test room scenes A–F. Rooms are built with built-in furniture plus the definition being
 * tested, then every instance is checked with the real engine rules (validatePlacement):
 * anything the engine would refuse is left out and reported, never forced in.
 * The rooms are only ever shown in the Studio sandbox, which never saves.
 */
import { createRoom } from '../model/room';
import type { FurnitureDefinition, FurnitureInstance, RoomData, Rotation, SurfaceDef } from '../model/types';
import { RoomBuilder, type Kids } from '../content/rooms/seed';
import { acceptsTags, placementModes, rotatedSize } from '../engine/geometry';
import { resolveOne, resolveRoom, type Catalog } from '../engine/resolve';
import { roomShape, validatePlacement } from '../engine/placement';

export type SceneId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
export const SCENES: Array<{ id: SceneId; name: string }> = [
  { id: 'A', name: '標準地面' },
  { id: 'B', name: '混合家具' },
  { id: 'C', name: '桌面小物' },
  { id: 'D', name: '承載家具' },
  { id: 'E', name: '空中建築' },
  { id: 'F', name: '牆面與地板' },
];

export interface SceneResult { room: RoomData; placed: number; rejected: number; testPlaced: number; testRejected: number }

const TEST_ITEMS = ['mfr-coffee-cup', 'mfr-plush-bear', 'mfr-book', 'mfr-vase'];

/** Kids spread along a surface, only the ones that fit and are accepted. */
function kidsFor(surface: SurfaceDef, catalog: Catalog, ids: string[], max = 3): Kids {
  if (surface.enabled === false) return [];
  const fits = ids
    .map((id) => catalog.get(id))
    .filter((d): d is FurnitureDefinition => !!d)
    .filter((d) => (surface.kind === 'ground' ? !placementModes(d).includes('spatial') && d.placementType === 'floor' : placementModes(d).includes('surface') && acceptsTags(surface, d.stackTags)))
    .filter((d) => d.footprint.w <= surface.rect.x1 - surface.rect.x0 + 1e-6 && d.footprint.d <= surface.rect.y1 - surface.rect.y0 + 1e-6);
  const out: Kids = [];
  let x = surface.rect.x0;
  const cy = (surface.rect.y0 + surface.rect.y1) / 2;
  for (const d of fits) {
    if (out.length >= max) break;
    if (x + d.footprint.w > surface.rect.x1 + 1e-6) break;
    out.push({ id: d.id, at: [x + d.footprint.w / 2, cy], surface: surface.id });
    x += d.footprint.w + 0.06;
  }
  return out;
}

function canSitOn(def: FurnitureDefinition, s: SurfaceDef) {
  if (s.enabled === false) return false;
  const modes = placementModes(def);
  if (modes.includes('spatial')) return false;
  if (s.kind === 'ground') return def.placementType === 'floor';
  return modes.includes('surface') && acceptsTags(s, def.stackTags);
}

/** Places the tested item in the most natural way for its placement rules. */
function placeTested(b: RoomBuilder, def: FurnitureDefinition, x: number, y: number, rot: Rotation, kids: Kids = []) {
  const modes = placementModes(def);
  if (def.placementType === 'wall') return b.wall(def.id, rot % 2 === 0 ? 'right' : 'left', x, def.wallElevation ?? 1.25, undefined, kids);
  if (modes.includes('spatial') && !modes.includes('ground')) return b.block(def.id, x, y, 0, undefined, rot, kids);
  return b.floor(def.id, x, y, rot, undefined, kids, kids[0]?.surface ?? 'top');
}

function sizeFor(def: FurnitureDefinition, min: number) {
  const s = Math.max(def.footprint.w, def.footprint.d);
  return Math.min(16, Math.max(min, Math.ceil(s * 2 + 3)));
}

export function buildScene(scene: SceneId, def: FurnitureDefinition, catalog: Catalog): SceneResult {
  const b = new RoomBuilder();
  const rots = (def.availableRotations.length ? def.availableRotations : [0]) as Rotation[];
  const s0 = rotatedSize(def.footprint.w, def.footprint.d, rots[0]);
  let room: RoomData;
  const tested = new Set<string>();
  const mark = (i: FurnitureInstance | undefined) => { if (i) tested.add(i.instanceId); return i; };

  switch (scene) {
    case 'A': {
      // every available rotation side by side on a plain floor
      const n = sizeFor(def, 6) + (rots.length - 1) * Math.ceil(Math.max(def.footprint.w, def.footprint.d) + 1);
      room = createRoom('測試室 A', Math.min(16, n), sizeFor(def, 6));
      room.floorData.tiles.fill('tile-white');
      let x = 1;
      for (const r of def.placementType === 'wall' ? rots.slice(0, 2) : rots) {
        const s = rotatedSize(def.footprint.w, def.footprint.d, r);
        mark(placeTested(b, def, def.placementType === 'wall' ? 1 : x, 1, r));
        x += Math.ceil(s.w) + 1;
      }
      break;
    }
    case 'B': {
      room = createRoom('測試室 B', 9, 9);
      b.floor('mfr-loveseat', 0, 3, 1, 'coral');
      b.floor('mfr-round-table', 2.5, 3.5, 0, 'oak');
      b.floor('mfr-dining-chair', 2.5, 5, 2, 'oak-pink');
      b.floor('mfr-bookcase', 0, 0, 0, 'oak');
      b.floor('mfr-big-plant', 2.25, 0, 0, 'terracotta');
      b.floor('mfr-armchair', 6, 6, 3);
      const x = Math.max(4, Math.min(9 - s0.w, 4.5));
      mark(placeTested(b, def, def.placementType === 'wall' ? 3.5 : x, def.placementType === 'wall' ? 0 : 1.5, rots[0]));
      break;
    }
    case 'C': {
      // the tested item on tables, cabinets and shelves of different heights
      room = createRoom('測試室 C', 9, 8);
      const hosts: Array<[string, number, number, Rotation, string?]> = [
        ['mfr-round-table', 1, 4, 0, 'oak'], ['mfr-desk', 3, 0, 0, 'walnut'], ['mfr-low-cabinet', 5.5, 0, 0, 'oak-mint'],
        ['mfr-bookcase', 0, 0, 0, 'white'], ['mfr-long-table', 3, 4, 0, 'cream'],
      ];
      let placedOnHost = false;
      for (const [id, x, y, r, v] of hosts) {
        const h = catalog.get(id);
        const top = h?.surfaces[0];
        const kids: Kids = top && canSitOn(def, top) && def.footprint.w <= top.rect.x1 - top.rect.x0 && def.footprint.d <= top.rect.y1 - top.rect.y0
          ? [{ id: def.id, at: [(top.rect.x0 + top.rect.x1) / 2, (top.rect.y0 + top.rect.y1) / 2], surface: top.id }] : [];
        const host = b.floor(id, x, y, r, v, kids, top?.id ?? 'top');
        if (kids.length) { placedOnHost = true; for (const i of b.items) if (i.parentInstanceId === host.instanceId) tested.add(i.instanceId); }
      }
      b.wall('mfr-wall-shelf', 'left', 5, 1.4, 'oak', canSitOn(def, catalog.get('mfr-wall-shelf')!.surfaces[0]) && def.footprint.w <= 0.96 && def.footprint.d <= 0.42
        ? [{ id: def.id, at: [0.5, 0.21] }] : []);
      for (const i of b.items) if (i.furnitureId === def.id) tested.add(i.instanceId);
      if (!placedOnHost) mark(placeTested(b, def, def.placementType === 'wall' ? 6 : 6.5, def.placementType === 'wall' ? 0 : 5, rots[0]));
      break;
    }
    case 'D': {
      // test objects on every surface of the tested item
      const n = sizeFor(def, 6);
      room = createRoom('測試室 D', n, n);
      const kids: Kids = [];
      for (const s of def.surfaces) kids.push(...kidsFor(s, catalog, s.kind === 'ground' ? ['mfr-small-plant', 'mfr-vase'] : TEST_ITEMS));
      const host = placeTested(b, def, def.placementType === 'wall' ? 1.5 : Math.max(1, (n - s0.w) / 2), Math.max(1, (n - s0.d) / 2), rots[0], kids);
      mark(host);
      if (rots.length > 1 && def.placementType !== 'wall') {
        // a rotated copy checks that children follow the parent's rotation
        const r = rots[1];
        const s = rotatedSize(def.footprint.w, def.footprint.d, r);
        mark(placeTested(b, def, Math.max(0, n - s.w - 0.5), 0.5, r, kids.map((k) => ({ ...k }))));
      }
      break;
    }
    case 'E': {
      // blocks: a raised platform with stairs, the tested item on top
      room = createRoom('測試室 E', 10, 10);
      b.block('blk-pillar', 4, 4, 0, 'milk');
      b.block('blk-pillar', 7, 4, 0, 'milk');
      b.block('blk-pillar', 4, 7, 0, 'milk');
      b.block('blk-pillar', 7, 7, 0, 'milk');
      const platform: Array<[number, number]> = [[4, 4], [6, 4], [4, 6], [6, 6]];
      const plates = platform.map(([x, y]) => b.block('blk-big-plate', x, y, 2, 'maple'));
      b.block('blk-half', 3, 6, 0, 'butter');
      b.block('blk-cube', 2, 6, 0, 'peach');
      b.block('blk-half', 2, 6, 1, 'peach');
      b.block('blk-big-plate', 0, 0, 3, 'glass-sky');
      const modes = placementModes(def);
      if (def.placementType === 'wall') mark(placeTested(b, def, 2, 0, rots[0]));
      else if (modes.includes('spatial')) {
        mark(b.block(def.id, 4 + Math.max(0, (4 - s0.w) / 2), 4 + Math.max(0, (4 - s0.d) / 2), 2.125, undefined, rots[0]));
        mark(b.block(def.id, 0, 0, 3.125, undefined, rots[0]));
      } else if (s0.w <= 2 && s0.d <= 2) {
        // stand on one 2x2 plate (a ground surface), the engine parents it to the plate
        const plate = plates[0];
        const inst: FurnitureInstance = {
          instanceId: `fi_t${Date.now().toString(36)}`, furnitureId: def.id, rotation: rots[0], position: { x: 0, y: 0, z: 0 },
          parentInstanceId: plate.instanceId, surfaceId: 'top', localPosition: { x: 1, y: 1 },
        };
        b.items.push(inst);
        mark(inst);
      } else mark(placeTested(b, def, 0.5, 6, rots[0]));
      break;
    }
    case 'F': {
      room = createRoom('測試室 F', 8, 8);
      room.wallData.left.wallpaper = 'flower';
      room.wallData.right.wallpaper = 'mint-stripe';
      room.floorData.tiles = room.floorData.tiles.map((_, i) => (Math.floor(i / 8) < 4 ? 'wood-light' : 'tile-white'));
      b.wall('mfr-window', 'right', 2, 1.1, undefined);
      b.wall('mfr-painting', 'left', 2, 1.5, 'meadow');
      b.floor('mfr-rug', 2, 3, 0, 'rose');
      if (def.placementType === 'wall') {
        mark(placeTested(b, def, 4.5, 0, 0));
        if (rots.includes(1)) mark(placeTested(b, def, 4.5, 0, 1));
      } else mark(placeTested(b, def, Math.max(0.5, 4 - s0.w / 2), Math.max(0.5, 4 - s0.d / 2), rots[0]));
      break;
    }
  }
  const { kept, rejected } = keepValid(room!, b.items, catalog);
  const testPlaced = kept.filter((i) => tested.has(i.instanceId)).length;
  return {
    room: { ...room!, furnitureInstances: kept },
    placed: kept.length, rejected: rejected.length,
    testPlaced, testRejected: rejected.filter((i) => tested.has(i.instanceId)).length,
  };
}

/** Adds instances one by one with the engine's own validation; refused ones (and their children) are dropped. */
export function keepValid(room: RoomData, items: FurnitureInstance[], catalog: Catalog) {
  const shape = roomShape(room);
  const kept: FurnitureInstance[] = [];
  const rejected: FurnitureInstance[] = [];
  const dropped = new Set<string>();
  for (const inst of items) {
    if (inst.parentInstanceId && dropped.has(inst.parentInstanceId)) { dropped.add(inst.instanceId); rejected.push(inst); continue; }
    const def = catalog.get(inst.furnitureId);
    if (!def) { dropped.add(inst.instanceId); rejected.push(inst); continue; }
    const resolved = resolveRoom({ ...room, furnitureInstances: kept }, catalog);
    const parent = inst.parentInstanceId ? resolved.get(inst.parentInstanceId) : undefined;
    const cand = resolveOne(inst, def, parent);
    const ok = validatePlacement(shape, resolved, cand, new Set()).ok;
    if (ok) kept.push(inst);
    else { dropped.add(inst.instanceId); rejected.push(inst); }
  }
  return { kept, rejected };
}
