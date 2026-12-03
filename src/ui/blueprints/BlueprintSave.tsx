/**
 * "Save as blueprint" (§9.3 / §9.4 / §9.5 / §9.6): the selection (with what it carries) becomes
 * a blueprint. Items standing on unselected furniture are never silently made to float: the
 * player picks "include the supports" or (only when every such item can float) "detach".
 * The origin is chosen with a live preview pin.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useStudio } from '../hooks';
import type { Studio } from '../../studio/studio';
import { Icon, IconButton, Segmented, TextButton } from '../components/controls';
import { dialogs, toast } from '../components/overlays';
import { anchorFor, externalSupports } from '../../engine/blueprint';
import { blueprintsRepo } from '../../data/blueprints';
import { BLUEPRINT_LIMITS, type Blueprint, type BlueprintCategory, type BlueprintOrigin } from '../../model/blueprint';
import { FurnitureThumb } from '../collection/shared';
import { renderBlueprintBlob, sizeText, storeCover } from './common';
import { CategoryPicker, NumStep, TagEditor } from './fields';
import * as I from '../icons';

export interface SaveOpts { withSupports?: boolean; detach?: boolean }

/** Asks about outside supports first; null = cancelled. */
export async function beginSaveBlueprint(studio: Studio): Promise<SaveOpts | null> {
  const ids = studio.selectionIds();
  if (!ids.length) return null;
  const issues = externalSupports(studio.state.room, studio.catalog, ids);
  if (!issues.length) return {};
  const res = studio.resolved();
  const names = [...new Set(issues.map((i) => res.get(i.id)?.def.name ?? '家具'))];
  const canFloat = issues.every((i) => i.canFloat);
  const pick = await dialogs.choose({
    message: `有 ${issues.length} 件放在沒有選到的家具上`,
    detail: names.slice(0, 6),
    options: [
      { id: 'with', text: '連同底下的家具一起存', tone: 'accent' },
      ...(canFloat ? [{ id: 'detach', text: '讓它們在藍圖裡懸空' }] : []),
    ],
  });
  if (pick === 'with') return { withSupports: true };
  if (pick === 'detach') return { detach: true };
  return null;
}

/** Category guess from what is in it. */
function guessCategory(bp: Blueprint, studio: Studio): BlueprintCategory {
  const defs = bp.items.map((i) => studio.catalog.get(i.furnitureId));
  const blocks = defs.every((d) => d?.category === 'block');
  const floating = bp.items.some((i) => !i.parentKey && i.position.z > 0);
  if (blocks) return floating ? 'sky' : 'building';
  if (defs.every((d) => d?.category === 'plant' || d?.category === 'block')) return 'garden';
  return 'furniture-set';
}

export function BlueprintSaveSheet({ opts, onClose }: { opts: SaveOpts; onClose: () => void }) {
  const [, studio] = useStudio();
  const catalog = studio.catalog;
  const base = useMemo(() => studio.captureSelection({ name: '' }, opts), []);
  const ok = base.ok ? base.blueprint : undefined;
  const firstName = ok ? catalog.get(ok.items[0].furnitureId)?.name ?? '家具' : '';
  const [name, setName] = useState(() => (ok ? (ok.items.length > 1 ? `${firstName}等 ${ok.items.length} 件` : firstName) : ''));
  const [category, setCategory] = useState<BlueprintCategory>(() => (ok ? guessCategory(ok, studio) : 'furniture-set'));
  const [tags, setTags] = useState<string[]>([]);
  const [description, setDescription] = useState('');
  const [origin, setOrigin] = useState<BlueprintOrigin>({ kind: 'min' });
  const [preview, setPreview] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => { sheetRef.current?.focus({ preventScroll: true }); }, []);

  useEffect(() => {
    if (base.ok) return;
    const msg = base.reason === 'cannot-float' ? '有家具不能懸空，請連同底下的家具一起存' : base.reason === 'missing' ? '選取中有找不到定義的家具' : '沒有選取任何家具';
    void dialogs.alert(msg).then(onClose);
  }, []);

  const bp = useMemo(() => (ok ? { ...ok, origin, anchor: anchorFor(ok, catalog, origin) } : undefined), [origin]);
  useEffect(() => {
    if (!bp) return;
    let live = true;
    let url: string | undefined;
    void renderBlueprintBlob(bp, catalog, { maxEdge: 480, marker: bp.anchor }).then((b) => {
      if (!live || !b) return;
      url = URL.createObjectURL(b);
      setPreview(url);
    });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [bp]);

  if (!bp) return null;
  const roots = bp.items.filter((i) => !i.parentKey);
  const custom = origin.kind === 'custom' ? origin : { kind: 'custom' as const, ...bp.anchor };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const now = Date.now();
      const final: Blueprint = { ...bp, name: name.trim() || firstName || '我的藍圖', category, tags, createdAt: now, updatedAt: now };
      const desc = description.trim();
      if (desc) final.description = desc; else delete final.description;
      const cover = await storeCover(final, catalog);
      if (cover) final.cover = cover;
      const saved = await blueprintsRepo.put(final);
      toast(`已存成藍圖「${saved.name}」`);
      onClose();
    } catch (e) {
      console.error(e);
      void dialogs.alert((e as Error).message || '儲存失敗');
    } finally {
      setBusy(false);
    }
  };

  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !dialogs.isOpen() && !busy) { e.stopPropagation(); onClose(); } };
  return (
    <div class="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()} onKeyDown={onKey}>
      <div class="sheet bp-sheet" role="dialog" aria-modal="true" aria-label="存成藍圖" tabIndex={-1} ref={sheetRef}>
        <div class="sheet-head">
          <Icon path={I.mdiLayersPlus} size={22} />
          <h2 class="sheet-title">{name || firstName}</h2>
          <div class="grow" />
          <IconButton icon={I.mdiClose} label="關閉" tone="ghost" disabled={busy} onClick={onClose} />
        </div>
        <div class="sheet-body">
          <div class="sheet-cover bp-preview">
            {preview ? <img src={preview} alt="" draggable={false} /> : <Icon path={I.mdiLayersTripleOutline} size={48} />}
            <div class="bp-stats">
              <span data-tip="家具數量"><Icon path={I.mdiSofaOutline} size={14} />{bp.items.length}</span>
              <span data-tip="大小（寬×深×高）"><Icon path={I.mdiCubeOutline} size={14} />{sizeText(bp.bounds)}</span>
              {bp.rotations.length < 4 && <span data-tip={bp.rotations.length > 1 ? '只能轉成部分方向' : '放置時不能旋轉'}><Icon path={I.mdiRotateRight} size={14} />{bp.rotations.length}</span>}
            </div>
          </div>

          <section class="sheet-sec" aria-label="放置基準點">
            <div class="sec-head"><Icon path={I.mdiMapMarkerOutline} size={20} />
              <Segmented<BlueprintOrigin['kind']>
                label="放置基準點"
                value={origin.kind}
                onChange={(k) => setOrigin(k === 'item' ? { kind: 'item', key: roots[0].key } : k === 'custom' ? { kind: 'custom', ...bp.anchor } : { kind: k })}
                options={[
                  { value: 'min', icon: I.mdiArrowBottomLeftThick, label: '最低的角落' },
                  { value: 'center', icon: I.mdiImageFilterCenterFocus, label: '底部中心' },
                  { value: 'item', icon: I.mdiSofaOutline, label: '指定一件家具' },
                  { value: 'custom', icon: I.mdiCrosshairsGps, label: '自訂位置' },
                ]}
              />
            </div>
            {origin.kind === 'item' && (
              <div class="bp-roots">
                {roots.map((it) => {
                  const def = catalog.get(it.furnitureId);
                  const on = origin.key === it.key;
                  return def ? (
                    <button type="button" key={it.key} class={`bp-root ${on ? 'is-on' : ''}`} aria-pressed={on} aria-label={def.name} data-tip={def.name} onClick={() => setOrigin({ kind: 'item', key: it.key })}>
                      <FurnitureThumb def={def} variant={it.variant} size={64} />
                    </button>
                  ) : null;
                })}
              </div>
            )}
            {origin.kind === 'custom' && (
              <div class="bp-custom">
                <NumStep icon={I.isoWidth} label="X" value={custom.x} step={0.5} min={0} max={bp.bounds.w} onChange={(x) => setOrigin({ ...custom, x })} />
                <NumStep icon={I.isoDepth} label="Y" value={custom.y} step={0.5} min={0} max={bp.bounds.d} onChange={(y) => setOrigin({ ...custom, y })} />
                <NumStep icon={I.mdiArrowUpDown} label="高度" value={custom.z} step={0.5} min={0} max={bp.bounds.h} onChange={(z) => setOrigin({ ...custom, z })} />
              </div>
            )}
          </section>

          <section class="sheet-sec form-sec">
            <label class="field"><Icon path={I.mdiFormatText} size={18} />
              <input class="text-input" value={name} maxLength={BLUEPRINT_LIMITS.name} aria-label="藍圖名稱" placeholder="藍圖名稱" onInput={(e) => setName((e.target as HTMLInputElement).value)} />
            </label>
            <CategoryPicker value={category} onChange={setCategory} />
            <TagEditor tags={tags} onChange={setTags} />
            <textarea class="text-input text-area" value={description} maxLength={BLUEPRINT_LIMITS.description} rows={3} aria-label="說明" placeholder="說明"
              onInput={(e) => setDescription((e.target as HTMLTextAreaElement).value)} />
          </section>
        </div>
        <div class="sheet-foot pack-foot">
          <TextButton disabled={busy} onClick={onClose}>取消</TextButton>
          <TextButton tone="accent" disabled={busy} onClick={() => void save()}>
            <span class={`btn-glyph ${busy ? 'is-spin' : ''}`}><Icon path={busy ? I.mdiLoading : I.mdiContentSaveOutline} size={18} /></span>儲存
          </TextButton>
        </div>
      </div>
    </div>
  );
}

/** Opens the save sheet from anywhere (registered by the shell). */
let opener: ((o: SaveOpts) => void) | undefined;
export const blueprintSave = {
  register(fn: (o: SaveOpts) => void) { opener = fn; return () => { if (opener === fn) opener = undefined; }; },
  async start(studio: Studio) {
    const o = await beginSaveBlueprint(studio);
    if (o) opener?.(o);
  },
};
