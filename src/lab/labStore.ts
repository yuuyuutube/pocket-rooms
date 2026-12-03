/**
 * Lab actions that touch storage: drafts, publishing, image processing.
 * Drafts never reach rooms; only publish() writes into the live catalog.
 */
import type { DraftRecord } from '../data/db';
import { draftsRepo } from '../data/repo';
import { hasAsset } from '../data/assets';
import type { FurnitureCatalog } from '../data/catalog';
import { newId } from '../model/room';
import type { CustomMaterial, FurnitureDefinition, ImageRecipe, ImageView, Rotation } from '../model/types';
import { checkCustomMaterial, checkFurnitureDefinition, type Issue } from '../model/furnitureSchema';
import { applyRecipe, opaqueBounds, processedSize, remapAnchor } from './imageOps';
import { originalPixels, storeProcessed } from './imageIO';
import { USER_SERIES } from './draft';

export type WorkKind = DraftRecord['kind'];

export interface Work {
  draftId: string;
  kind: WorkKind;
  data: FurnitureDefinition | CustomMaterial;
  /** Published item this work edits. */
  publishedId?: string;
  /** A draft record exists in IndexedDB. */
  isDraft: boolean;
  /** Matches what is stored (draft or published). */
  saved: boolean;
}

export type LibItem =
  | { kind: 'draft'; rec: DraftRecord }
  | { kind: 'published'; def: FurnitureDefinition }
  | { kind: 'material'; mat: CustomMaterial };

export async function loadLibrary(catalog: FurnitureCatalog): Promise<LibItem[]> {
  const drafts = await draftsRepo.list();
  const editing = new Set(drafts.map((d) => d.publishedId).filter(Boolean));
  return [
    ...drafts.map((rec): LibItem => ({ kind: 'draft', rec })),
    ...catalog.custom().filter((d) => !editing.has(d.id)).map((def): LibItem => ({ kind: 'published', def })),
    ...catalog.materials.filter((m) => !editing.has(m.id)).map((mat): LibItem => ({ kind: 'material', mat })),
  ];
}

export function workFromDraft(rec: DraftRecord): Work {
  return { draftId: rec.id, kind: rec.kind, data: rec.data, publishedId: rec.publishedId, isDraft: true, saved: true };
}

/** Opening a published item edits a copy; nothing is written until the copy changes. */
export function workFromPublished(data: FurnitureDefinition | CustomMaterial): Work {
  const kind: WorkKind = 'custom' in data ? data.kind : 'furniture';
  return { draftId: newId('draft'), kind, data: JSON.parse(JSON.stringify(data)), publishedId: data.id, isDraft: false, saved: true };
}

export function newWork(kind: WorkKind, data: FurnitureDefinition | CustomMaterial): Work {
  return { draftId: newId('draft'), kind, data, isDraft: false, saved: false };
}

export async function saveDraft(w: Work): Promise<Work> {
  await draftsRepo.put({ id: w.draftId, kind: w.kind, data: w.data, publishedId: w.publishedId, savedAt: Date.now() });
  return { ...w, isDraft: true, saved: true };
}

export async function discardDraft(w: Work) {
  if (w.isDraft) await draftsRepo.delete(w.draftId);
}

/** Every asset id a definition or material refers to. */
export function assetIds(data: FurnitureDefinition | CustomMaterial): string[] {
  const out = new Set<string>();
  if ('custom' in data) {
    if (data.assetId) out.add(data.assetId);
    if (data.source) out.add(data.source.original);
    return [...out];
  }
  const add = (views?: Partial<Record<Rotation, ImageView>>) => {
    for (const v of Object.values(views ?? {})) {
      if (v?.assetId) out.add(v.assetId);
      if (v?.source) out.add(v.source.original);
    }
  };
  if (data.art.kind === 'image') add(data.art.views);
  for (const v of data.variants) add(v.views);
  return [...out];
}

/** Full validation including asset presence. */
export async function validateWork(w: Work): Promise<{ issues: Issue[]; value?: FurnitureDefinition | CustomMaterial }> {
  const ids = assetIds(w.data);
  const present = new Set<string>();
  for (const id of ids) if (await hasAsset(id)) present.add(id);
  const assets = (id: string) => present.has(id);
  return w.kind === 'furniture' ? checkFurnitureDefinition(w.data, { assets }) : checkCustomMaterial(w.data, { assets });
}

/** Quick synchronous validation for the status chip (assets assumed present). */
export function quickIssues(w: Work): Issue[] {
  return (w.kind === 'furniture' ? checkFurnitureDefinition(w.data) : checkCustomMaterial(w.data)).issues;
}

export async function ensureUserSeries(catalog: FurnitureCatalog, id: string) {
  if (id === USER_SERIES.id && !catalog.collection(id)) await catalog.saveCollection(USER_SERIES);
}

/**
 * Re-processes a view's image from its original with a new recipe. The anchor is carried
 * through the original, so the furniture keeps its place in the room.
 */
export async function processView(view: ImageView, recipe: ImageRecipe): Promise<ImageView> {
  const orig = await originalPixels(recipe.original);
  const img = applyRecipe(orig, recipe);
  if (!opaqueBounds(img, 0)) throw new Error('處理後的圖片完全透明，請降低去背容許值');
  const assetId = await storeProcessed(img);
  const from = view.source ?? { original: recipe.original, w: recipe.w, h: recipe.h };
  const anchor = remapAnchor(view.anchor, from, recipe);
  return { ...view, assetId, anchor, source: recipe };
}

export { processedSize };
