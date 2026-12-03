/** Shared pieces of the BLUEPRINT UI (STAGE 4.4): library data hook, covers, category icons. */
import { useEffect, useState } from 'preact/hooks';
import { blueprintsRepo, onBlueprintsChanged, sampleFavorites } from '../../data/blueprints';
import { assetUrl, putAsset } from '../../data/assets';
import { sampleBlueprints } from '../../content/blueprints';
import { resolveBlueprint } from '../../engine/blueprint';
import type { Catalog } from '../../engine/resolve';
import { renderArrangement } from '../../render/arrangement';
import type { Blueprint, BlueprintCategory } from '../../model/blueprint';
import { Icon } from '../components/controls';
import * as I from '../icons';

export const BP_CATEGORY_ICON: Record<BlueprintCategory, string> = {
  stairs: I.mdiStairs, 'furniture-set': I.mdiSofaSingleOutline, building: I.mdiHomeCityOutline, garden: I.mdiFlowerOutline,
  sky: I.mdiCloudOutline, shop: I.mdiStorefrontOutline, art: I.mdiPaletteOutline, illusion: I.mdiCubeScan, festive: I.mdiPartyPopper,
};

export interface BlueprintLists {
  /** The player's blueprints, archived ones included (newest first). */
  mine: Blueprint[];
  /** Read-only samples (favorite flag from kv). */
  samples: Blueprint[];
  ready: boolean;
}

/** Live list of blueprints (re-reads on every change). */
export function useBlueprints(): BlueprintLists {
  const [v, set] = useState<BlueprintLists>({ mine: [], samples: [], ready: false });
  useEffect(() => {
    let live = true;
    const load = async () => {
      const [mine, favs] = await Promise.all([blueprintsRepo.list(), sampleFavorites.get()]);
      const samples = sampleBlueprints().map((b) => (favs.includes(b.id) ? { ...b, favorite: true } : b));
      if (live) set({ mine, samples, ready: true });
    };
    void load();
    const off = onBlueprintsChanged(() => void load());
    return () => { live = false; off(); };
  }, []);
  return v;
}

/** Renders a blueprint arrangement to a PNG blob (covers, previews). */
export async function renderBlueprintBlob(bp: Blueprint, catalog: Catalog, opts: { maxEdge?: number; marker?: { x: number; y: number; z: number } } = {}): Promise<Blob | undefined> {
  const { resolved } = resolveBlueprint(bp, catalog);
  const canvas = await renderArrangement(resolved, { maxEdge: opts.maxEdge ?? 320, marker: opts.marker });
  if (!canvas) return undefined;
  return new Promise<Blob | undefined>((ok) => canvas.toBlob((b) => ok(b ?? undefined), 'image/png'));
}

/** Renders and stores a cover image; returns its asset id. */
export async function storeCover(bp: Blueprint, catalog: Catalog): Promise<string | undefined> {
  const blob = await renderBlueprintBlob(bp, catalog);
  return blob ? putAsset(blob) : undefined;
}

const covers = new Map<string, Promise<string | undefined>>();

/** Cover URL: the stored cover, else an automatic render (cached per version). */
export function blueprintCoverUrl(bp: Blueprint, catalog: Catalog): Promise<string | undefined> {
  const k = `${bp.id}@${bp.updatedAt}|${bp.cover ?? ''}`;
  let p = covers.get(k);
  if (!p) {
    p = (async () => {
      if (bp.cover) {
        const u = await assetUrl(bp.cover);
        if (u) return u;
      }
      const blob = await renderBlueprintBlob(bp, catalog);
      return blob ? URL.createObjectURL(blob) : undefined;
    })().catch(() => undefined);
    covers.set(k, p);
  }
  return p;
}

export function BlueprintCover({ bp, catalog, class: cls }: { bp: Blueprint; catalog: Catalog; class?: string }) {
  const [url, setUrl] = useState<string | undefined>();
  useEffect(() => {
    let live = true;
    void blueprintCoverUrl(bp, catalog).then((u) => live && setUrl(u));
    return () => { live = false; };
  }, [bp.id, bp.updatedAt, bp.cover]);
  return url ? <img class={cls} src={url} alt="" draggable={false} /> : <span class={cls}><Icon path={I.mdiLayersTripleOutline} size={28} /></span>;
}

/** Opens the blueprint library from anywhere (the shell registers the opener). */
let opener: ((focus?: string) => void) | undefined;
export const blueprintLibrary = {
  register(fn: (focus?: string) => void) { opener = fn; return () => { if (opener === fn) opener = undefined; }; },
  open(focus?: string) { opener?.(focus); },
};

/** Size label, e.g. 3×2×1.5. */
export const sizeText = (b: Blueprint['bounds']) => `${+b.w.toFixed(2)}×${+b.d.toFixed(2)}×${+b.h.toFixed(2)}`;
