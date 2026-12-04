/**
 * BLUEPRINT library (§9.10): covers first; search, categories, favourites, samples, archive.
 * One tap starts placing; the sheet (…) has rename / category / tags / description, versions,
 * dependencies, edit in a test room, duplicate, export, archive and (archived only) delete.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useStudio } from '../hooks';
import { Icon, IconButton, TextButton } from '../components/controls';
import { dialogs, toast } from '../components/overlays';
import { blueprintsRepo, sampleFavorites } from '../../data/blueprints';
import { isSampleBlueprint } from '../../content/blueprints';
import { BLUEPRINT_CATEGORIES, BLUEPRINT_LIMITS, categoryName, type Blueprint, type BlueprintCategory } from '../../model/blueprint';
import { newId } from '../../model/room';
import { exportPack } from '../../lab/packStore';
import { PACK_ID } from '../../lab/packIO';
import { downloadBlob, safeFileName } from '../../render/photo';
import { PackImportButton } from '../collection/PackImport';
import { FurnitureThumb } from '../collection/shared';
import { formatDate } from '../world/common';
import type { Studio } from '../../studio/studio';
import { BlueprintCover, BP_CATEGORY_ICON, sizeText, storeCover, useBlueprints } from './common';
import { CategoryPicker, TagEditor } from './fields';
import { editBlueprint } from './edit';
import { useProgressive } from '../progressive';
import * as I from '../icons';

type Filter = 'all' | 'fav' | 'samples' | 'archived' | `cat:${BlueprintCategory}`;

const ORIGIN_TEXT = { min: '最低的角落', center: '底部中心', item: '指定一件家具', custom: '自訂位置' } as const;

export function BlueprintLibrary({ focus, onClose }: { focus?: string; onClose: () => void }) {
  const [s, studio] = useStudio();
  const { mine, samples, ready } = useBlueprints();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState<string | null>(null);
  const [sheet, setSheet] = useState<string | null>(focus ?? null);

  const live$ = useRef({ sheet, query });
  live$.current = { sheet, query };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const cur = live$.current;
      if (e.key !== 'Escape' || dialogs.isOpen() || cur.sheet || document.querySelector('.bp-library .sheet-back')) return;
      if (cur.query !== null) setQuery(null);
      else onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const live = mine.filter((b) => !b.archived);
  const all = [...live, ...samples];
  const counts = useMemo(() => {
    const c: Partial<Record<BlueprintCategory, number>> = {};
    for (const b of all) c[b.category] = (c[b.category] ?? 0) + 1;
    return c;
  }, [mine, samples]);
  const shown = useMemo(() => {
    let list: Blueprint[];
    if (filter === 'archived') list = mine.filter((b) => b.archived);
    else if (filter === 'fav') list = all.filter((b) => b.favorite);
    else if (filter === 'samples') list = samples;
    else if (filter.startsWith('cat:')) list = all.filter((b) => b.category === filter.slice(4));
    else list = all;
    const q = query?.trim().toLowerCase();
    if (q) list = list.filter((b) => `${b.name} ${b.tags.join(' ')} ${categoryName(b.category)} ${b.description ?? ''}`.toLowerCase().includes(q));
    return list;
  }, [mine, samples, filter, query]);
  // Covers without a stored image are rendered on demand, so build them a screenful at a time.
  const { limit, sentinel, more } = useProgressive(shown.length, `${filter}|${query ?? ''}`, 48);

  const place = (bp: Blueprint) => {
    if (studio.state.photo) studio.setPhoto(false);
    if (studio.state.mode !== 'edit') studio.setMode('edit');
    const t = studio.state.tool;
    if (!(t.kind === 'blueprint' && t.id === bp.id)) studio.startBlueprint(bp);
    onClose();
  };
  const favorite = (bp: Blueprint) => (isSampleBlueprint(bp.id) ? sampleFavorites.toggle(bp.id) : blueprintsRepo.patch(bp.id, { favorite: bp.favorite ? undefined : true }));
  const archivedN = mine.length - live.length;
  const current = sheet ? [...mine, ...samples].find((b) => b.id === sheet) : undefined;
  const placing = s.tool.kind === 'blueprint' ? s.tool.id : undefined;

  return (
    <div class="world bp-library" role="dialog" aria-modal="true" aria-label="藍圖庫">
      <div class="world-head">
        <IconButton icon={I.mdiArrowLeft} label="返回房間" onClick={onClose} />
        <Icon path={I.mdiLayersTripleOutline} size={24} />
        <div class="grow" />
        <IconButton icon={I.mdiMagnify} label="搜尋藍圖" active={query !== null} onClick={() => setQuery(query === null ? '' : null)} />
        {!s.sandbox && <PackImportButton label="匯入藍圖或家具包" onInstalled={() => setFilter('all')} />}
      </div>

      <div class="world-filters">
        {query !== null ? (
          <div class="search-box">
            <Icon path={I.mdiMagnify} size={20} />
            <input class="text-input" autoFocus value={query} placeholder="名稱、標籤或分類" aria-label="搜尋藍圖" onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
            <IconButton icon={I.mdiClose} label="清除搜尋" size="sm" tone="ghost" onClick={() => setQuery(null)} />
          </div>
        ) : (
          <div class="world-tabs" role="tablist">
            <Tab on={filter === 'all'} onClick={() => setFilter('all')} icon={I.mdiViewGridOutline} label="全部藍圖" count={all.length} />
            <Tab on={filter === 'fav'} onClick={() => setFilter('fav')} icon={I.mdiHeartOutline} label="最愛" />
            <Tab on={filter === 'samples'} onClick={() => setFilter('samples')} icon={I.mdiStarFourPointsOutline} label="範例藍圖" count={samples.length} />
            <span class="tab-sep" />
            {BLUEPRINT_CATEGORIES.filter((c) => counts[c.id]).map((c) => (
              <Tab key={c.id} on={filter === `cat:${c.id}`} onClick={() => setFilter(`cat:${c.id}`)} icon={BP_CATEGORY_ICON[c.id]} label={c.name} text={c.name} count={counts[c.id]} />
            ))}
            {archivedN > 0 && <Tab on={filter === 'archived'} onClick={() => setFilter('archived')} icon={I.mdiArchiveOutline} label="封存" count={archivedN} />}
          </div>
        )}
      </div>

      <div class="world-grid">
        {shown.slice(0, limit).map((b) => (
          <BlueprintCard key={b.id} bp={b} studio={studio} placing={placing === b.id} onPlace={() => place(b)} onMore={() => setSheet(b.id)} onFavorite={() => void favorite(b)} />
        ))}
        {more && <span ref={sentinel} class="list-sentinel" aria-hidden="true" />}
        {ready && !shown.length && (
          <div class="world-empty" aria-label="沒有藍圖">
            <Icon path={filter === 'fav' ? I.mdiHeartOutline : filter === 'archived' ? I.mdiArchiveOutline : I.mdiLayersTripleOutline} size={48} />
          </div>
        )}
      </div>

      {current && (
        <BlueprintSheet
          bp={current}
          versions={mine.filter((b) => (b.family ?? b.id) === (current.family ?? current.id))}
          onClose={() => setSheet(null)}
          onOpen={(id) => setSheet(id)}
          onPlace={() => place(current)}
          onEdit={() => {
            setSheet(null);
            onClose();
            void editBlueprint(studio, current, () => {});
          }}
        />
      )}
    </div>
  );
}

function Tab({ on, onClick, icon, label, text, count }: { on: boolean; onClick: () => void; icon: string; label: string; text?: string; count?: number }) {
  return (
    <button type="button" role="tab" aria-selected={on} class={`world-tab ${on ? 'is-on' : ''} ${text ? 'has-text' : ''}`} onClick={onClick} aria-label={label} data-tip={text ? undefined : label}>
      <Icon path={icon} size={20} />
      {text && <span>{text}</span>}
      {count ? <span class="tab-count">{count}</span> : null}
    </button>
  );
}

function BlueprintCard({ bp, studio, placing, onPlace, onMore, onFavorite }: { bp: Blueprint; studio: Studio; placing: boolean; onPlace: () => void; onMore: () => void; onFavorite: () => void }) {
  const sample = isSampleBlueprint(bp.id);
  return (
    <div class={`room-card bp-card ${bp.archived ? 'is-archived' : ''} ${placing ? 'is-current' : ''}`}>
      <button type="button" class="room-card-main" onClick={onPlace} aria-label={`放置 ${bp.name}`}>
        <div class="room-thumb"><BlueprintCover bp={bp} catalog={studio.catalog} /></div>
        <div class="room-card-name">{bp.name}</div>
        <div class="room-card-meta">
          <span class="meta-cat" data-tip={categoryName(bp.category)}><Icon path={BP_CATEGORY_ICON[bp.category]} size={14} /></span>
          <span class="meta-count"><Icon path={I.mdiSofaOutline} size={14} />{bp.items.length}</span>
          <span>{sizeText(bp.bounds)}</span>
          {bp.version > 1 && <span class="meta-tag" data-tip="版本">v{bp.version}</span>}
          {sample && <span class="meta-count" data-tip="範例藍圖"><Icon path={I.mdiStarFourPointsOutline} size={14} /></span>}
          {bp.source && <span class="meta-count" data-tip="來自家具包"><Icon path={I.mdiPackageVariantClosed} size={14} /></span>}
        </div>
      </button>
      <button type="button" class={`room-fav ${bp.favorite ? 'is-on' : ''}`} aria-pressed={!!bp.favorite} aria-label={bp.favorite ? '取消最愛' : '設為最愛'} onClick={onFavorite}>
        <Icon path={bp.favorite ? I.mdiHeart : I.mdiHeartOutline} size={20} />
      </button>
      <div class="room-card-menu">
        <IconButton icon={I.mdiDotsHorizontal} label="藍圖資訊與管理" size="sm" tone="ghost" onClick={onMore} />
      </div>
    </div>
  );
}

const packIdFor = (bp: Blueprint) => {
  const id = `blueprint-${bp.id}`.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').slice(0, 60);
  return PACK_ID.test(id) ? id : `blueprint-${Date.now().toString(36)}`;
};

function BlueprintSheet({ bp, versions, onClose, onOpen, onPlace, onEdit }: {
  bp: Blueprint; versions: Blueprint[]; onClose: () => void; onOpen: (id: string) => void; onPlace: () => void; onEdit: () => void;
}) {
  const [s, studio] = useStudio();
  const catalog = studio.catalog;
  const sample = isSampleBlueprint(bp.id);
  const [busy, setBusy] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => { sheetRef.current?.focus({ preventScroll: true }); }, [bp.id]);
  const run = async (f: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try { await f(); } catch (e) { console.error(e); void dialogs.alert((e as Error).message || '操作失敗'); } finally { setBusy(false); }
  };
  const patch = (p: Parameters<typeof blueprintsRepo.patch>[1]) => run(() => blueprintsRepo.patch(bp.id, p));
  const text = (k: 'name' | 'description') => (e: Event) => {
    const v = (e.target as HTMLInputElement).value.trim();
    if (k === 'name' && !v) { (e.target as HTMLInputElement).value = bp.name; return; }
    if (v !== (bp[k] ?? '')) void patch({ [k]: v || undefined });
  };

  const duplicate = () => run(async () => {
    const now = Date.now();
    const copy = sample
      ? await blueprintsRepo.put({ ...JSON.parse(JSON.stringify(bp)), id: newId('bp'), name: `${bp.name} 複本`, createdAt: now, updatedAt: now, version: 1, favorite: undefined })
      : await blueprintsRepo.duplicate(bp.id);
    if (copy && !copy.cover) { const cover = await storeCover(copy, catalog); if (cover) await blueprintsRepo.patch(copy.id, { cover }); }
    if (copy) { toast(`已複製為「${copy.name}」`); onOpen(copy.id); }
  });
  const exportZip = () => run(async () => {
    const res = await exportPack({ packId: packIdFor(bp), version: `1.0.${Math.max(0, bp.version - 1)}`, name: bp.name, description: bp.description, furniture: [], materials: [], rooms: [], blueprints: [bp] }, catalog);
    downloadBlob(new Blob([res.zip as BlobPart], { type: 'application/zip' }), `${safeFileName(bp.name)}.zip`);
    toast(res.dependencies.furniture ? `已匯出（含 ${res.dependencies.furniture} 件自製家具）` : '已匯出藍圖');
  });
  const remove = () => run(async () => {
    const ok = await dialogs.confirm({ message: `永久刪除「${bp.name}」？刪除後無法復原。已經放進房間的家具不受影響。`, ok: '刪除', danger: true });
    if (!ok) return;
    await blueprintsRepo.delete(bp.id);
    if (s.tool.kind === 'blueprint' && s.tool.id === bp.id) studio.setTool({ kind: 'select' });
    onClose();
  });
  const recover = () => run(async () => {
    const cover = await storeCover(bp, catalog);
    if (cover) await blueprintsRepo.patch(bp.id, { cover });
  });

  const deps = bp.dependencies.map((d) => {
    const def = catalog.get(d.furnitureId);
    const state = !def ? 'missing' : catalog.isArchived(d.furnitureId) ? 'archived' : d.rev !== undefined && def.updatedAt !== d.rev ? 'changed' : 'ok';
    return { d, def, state, n: bp.items.filter((i) => i.furnitureId === d.furnitureId).length };
  });
  const missing = deps.filter((x) => x.state === 'missing').length;
  const sortedVersions = [...versions].sort((a, b) => a.version - b.version);
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !dialogs.isOpen() && !busy) { e.stopPropagation(); onClose(); } };

  return (
    <div class="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()} onKeyDown={onKey}>
      <div class="sheet bp-sheet" role="dialog" aria-modal="true" aria-label={bp.name} tabIndex={-1} ref={sheetRef}>
        <div class="sheet-head">
          <h2 class="sheet-title">{bp.name}</h2>
          <div class="grow" />
          <IconButton icon={I.mdiClose} label="關閉" tone="ghost" onClick={onClose} />
        </div>
        <div class="sheet-body">
          <div class="sheet-cover bp-preview">
            <BlueprintCover bp={bp} catalog={catalog} />
            {!sample && (
              <div class="sheet-cover-tools">
                <IconButton icon={I.mdiImageAutoAdjust} label="重新產生封面" size="sm" disabled={busy} onClick={() => void recover()} />
              </div>
            )}
          </div>

          <div class="sheet-actions">
            <TextButton tone="accent" disabled={missing > 0} onClick={onPlace}><Icon path={I.mdiLayersTripleOutline} size={18} />放置</TextButton>
            {!s.sandbox && <IconButton icon={I.mdiPencilRuler} label="在測試房間編輯" disabled={missing > 0} onClick={onEdit} />}
            <IconButton icon={I.mdiContentDuplicate} label={sample ? '複製成我的藍圖' : '複製'} disabled={busy} onClick={() => void duplicate()} />
            <IconButton icon={I.mdiTrayArrowUp} label="匯出" disabled={busy || missing > 0} onClick={() => void exportZip()} />
            {!sample && <IconButton icon={bp.archived ? I.mdiArchiveRemoveOutline : I.mdiArchiveOutline} label={bp.archived ? '取消封存' : '封存'} onClick={() => void patch({ archived: bp.archived ? undefined : true })} />}
            {!sample && bp.archived && <IconButton icon={I.mdiDeleteOutline} label="永久刪除" tone="danger" onClick={() => void remove()} />}
          </div>

          {sample ? (
            <section class="sheet-sec">
              <div class="chip-row">
                <span class="chip is-fixed"><Icon path={BP_CATEGORY_ICON[bp.category]} size={16} />{categoryName(bp.category)}</span>
                {bp.tags.map((t) => <span class="chip is-fixed" key={t}><Icon path={I.mdiTagOutline} size={14} />{t}</span>)}
              </div>
              {bp.description && <p class="series-desc">{bp.description}</p>}
            </section>
          ) : (
            <section class="sheet-sec form-sec" key={bp.id}>
              <label class="field"><Icon path={I.mdiFormatText} size={18} />
                <input class="text-input" defaultValue={bp.name} maxLength={BLUEPRINT_LIMITS.name} aria-label="藍圖名稱" placeholder="藍圖名稱" onBlur={text('name')} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
              </label>
              <CategoryPicker value={bp.category} onChange={(category) => void patch({ category })} />
              <TagEditor tags={bp.tags} onChange={(tags) => void patch({ tags })} />
              <textarea class="text-input text-area" defaultValue={bp.description ?? ''} maxLength={BLUEPRINT_LIMITS.description} rows={3} aria-label="說明" placeholder="說明" onBlur={text('description')} />
            </section>
          )}

          {sortedVersions.length > 1 && (
            <section class="sheet-sec" aria-label="版本">
              <div class="sec-head"><Icon path={I.mdiSourceBranch} size={20} /></div>
              <div class="chip-row">
                {sortedVersions.map((v) => (
                  <button type="button" key={v.id} class={`chip ${v.id === bp.id ? 'is-on' : ''}`} aria-pressed={v.id === bp.id} data-tip={formatDate(v.updatedAt, true)} onClick={() => onOpen(v.id)}>v{v.version}</button>
                ))}
              </div>
            </section>
          )}

          <dl class="sheet-info">
            <div data-tip="家具數量"><dt><Icon path={I.mdiSofaOutline} size={18} /></dt><dd>{bp.items.length}</dd></div>
            <div data-tip="大小（寬×深×高）"><dt><Icon path={I.mdiCubeOutline} size={18} /></dt><dd>{sizeText(bp.bounds)}</dd></div>
            <div data-tip="可以旋轉的方向"><dt><Icon path={I.mdiRotateRight} size={18} /></dt><dd>{bp.rotations.length === 1 ? '固定方向' : `${bp.rotations.length} 個方向`}</dd></div>
            <div data-tip="放置基準點"><dt><Icon path={I.mdiMapMarkerOutline} size={18} /></dt><dd>{ORIGIN_TEXT[bp.origin.kind]}</dd></div>
            {!sample && <div data-tip="建立日期"><dt><Icon path={I.mdiCalendarOutline} size={18} /></dt><dd>{formatDate(bp.createdAt)}</dd></div>}
            {!sample && <div data-tip="最後修改"><dt><Icon path={I.mdiClockOutline} size={18} /></dt><dd>{formatDate(bp.updatedAt, true)}</dd></div>}
            {bp.source && <div class="is-wide" data-tip="來自家具包"><dt><Icon path={I.mdiPackageVariantClosed} size={18} /></dt><dd>{bp.source.packId}{bp.source.version ? ` v${bp.source.version}` : ''}</dd></div>}
            {bp.camera && <div class="is-wide" data-tip="錯視作品：請用預設視角觀看"><dt><Icon path={I.mdiEyeRefreshOutline} size={18} /></dt><dd>預設視角</dd></div>}
          </dl>

          <section class="sheet-sec" aria-label="用到的家具">
            <div class="sec-head"><Icon path={I.mdiPuzzleOutline} size={20} /><span class="sec-count">{deps.length}</span></div>
            <div class="bp-deps">
              {deps.map(({ d, def, state, n }) => (
                <div class={`bp-dep is-${state}`} key={d.furnitureId} data-tip={state === 'missing' ? '這個世界沒有這件家具' : state === 'archived' ? '已封存的家具' : state === 'changed' ? '存藍圖之後改過' : undefined}>
                  <span class="bp-dep-img">{def ? <FurnitureThumb def={def} size={64} /> : <Icon path={I.mdiHelpCircleOutline} size={22} />}</span>
                  <span class="bp-dep-name">{def?.name ?? d.name}</span>
                  <span class="bp-dep-n">×{n}</span>
                  {state !== 'ok' && <Icon path={state === 'missing' ? I.mdiAlertCircleOutline : state === 'archived' ? I.mdiArchiveOutline : I.mdiUpdate} size={16} />}
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
