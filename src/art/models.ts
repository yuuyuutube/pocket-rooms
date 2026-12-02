import type { Prim, RenderedArt } from './iso3d';
import { renderPrims } from './iso3d';

/** A procedural model: variant parameters -> primitives in the rotation-0 local frame. */
export type ModelFn = (params: Record<string, string>) => Prim[];

const models = new Map<string, ModelFn>();
const cache = new Map<string, RenderedArt>();

export function registerModel(id: string, fn: ModelFn) {
  models.set(id, fn);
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
  const fn = models.get(id) ?? models.get('missing');
  if (!fn) throw new Error(`model ${id} not registered`);
  const art = renderPrims(fn(params), rotation);
  cache.set(key, art);
  return art;
}
