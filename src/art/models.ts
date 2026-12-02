import type { Prim, RenderedArt } from './iso3d';
import { renderPrims } from './iso3d';

/** A procedural model: variant parameters -> primitives in the rotation-0 local frame. */
export type ModelFn = (params: Record<string, string>) => Prim[];

const models = new Map<string, { fn: ModelFn; joinedSurfaces: boolean }>();
const cache = new Map<string, RenderedArt>();

export function registerModel(id: string, fn: ModelFn, joinedSurfaces = false) {
  models.set(id, { fn, joinedSurfaces });
  for (const key of cache.keys()) if (key.startsWith(`${id}|`)) cache.delete(key);
}

export function hasModel(id: string) {
  return models.has(id);
}

export function modelIds(): string[] {
  return [...models.keys()];
}

/** Renders (and memoises) a model view as SVG. */
export function renderModel(id: string, params: Record<string, string>, rotation: number): RenderedArt {
  const key = `${id}|${rotation}|${JSON.stringify(params)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const model = models.get(id) ?? models.get('missing');
  if (!model) throw new Error(`model ${id} not registered`);
  const art = renderPrims(model.fn(params), rotation, 3, model.joinedSurfaces);
  cache.set(key, art);
  return art;
}
