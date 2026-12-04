/**
 * FURNITURE COLLECTION (STAGE 4.2): a full-screen album for browsing, searching and using
 * furniture, plus the series catalog. It reads the same catalog, favourites and recents as
 * the room inventory; nothing here keeps a second copy of the collection.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useDismiss, useStudio } from '../hooks';
import { Icon, IconButton, Segmented } from '../components/controls';
import { dialogs } from '../components/overlays';
import * as I from '../icons';
import type { CategoryId, FurnitureDefinition } from '../../model/types';
import { roomsRepo } from '../../data/repo';
import { buildUsageIndex, type UsageIndex } from '../../data/furnitureUsage';
import { PackImportButton } from './PackImport';
import { FURNITURE_CATEGORY_LABEL, TRAITS, addedAt, matchesQuery, matchesTraits, type SearchContext, type TraitId } from '../../data/furnitureSearch';
import { CATEGORY_ORDER, CollectionTile, FURNITURE_CATEGORY_ICON } from './shared';
import { FurnitureSheet } from './FurnitureSheet';
import { SeriesGrid, SeriesPage } from './SeriesViews';
import { kvGet, kvSet } from '../../data/db';
import { useProgressive } from '../progressive';

type View = 'furniture' | 'series';
type Tab = 'all' | 'fav' | 'recent' | 'new' | 'builtin' | 'custom' | 'archived' | `cat:${CategoryId}`;
type Sort = 'catalog' | 'name' | 'added';
const NEW_LIMIT = 36;

export function CollectionPanel({ onClose, onOpenLab }: { onClose: () => void; onOpenLab: (defId: string) => void }) {
  const [s, studio] = useStudio();
  const catalog = studio.catalog;
  const [tick, setTick] = useState(0);
  const [view, setView] = useState<View>('furniture');
  const [tab, setTab] = useState<Tab>('all');
  const [query, setQuery] = useState<string | null>(null);
  const [traits, setTraits] = useState<TraitId[]>([]);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>('catalog');
  const [filterOpen, setFilterOpen] = useState(false);
  const [sheet, setSheet] = useState<string | null>(null);
  const [series, setSeries] = useState<string | null>(null);
  const [usage, setUsage] = useState<UsageIndex>(new Map());
  const filterRef = useRef<HTMLDivElement>(null);
  useDismiss(filterOpen, filterRef, () => setFilterOpen(false));

  useEffect(() => catalog.onChange(() => setTick((t) => t + 1)), []);
  const loadUsage = async () => {
    const cur = studio.state.sandbox ? undefined : studio.state.room;
    const saved = (await roomsRepo.allRecords()).filter((r) => r.id !== cur?.id);
    setUsage(buildUsageIndex(cur ? [cur, ...saved] : saved));
  };
  useEffect(() => {
    void loadUsage();
    void studio.refreshRooms();
    void kvGet<View>('collectionView', 'furniture').then((v) => setView(v === 'series' ? 'series' : 'furniture'));
  }, []);
  const changeView = (v: View) => { setView(v); setSeries(null); void kvSet('collectionView', v); };

  const busy = !!sheet || filterOpen;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || dialogs.isOpen() || busy || document.querySelector('.sheet-back')) return;
      if (series) setSeries(null);
      else if (query !== null) setQuery(null);
      else onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [busy, query, series]);

  const all = catalog.all();
  const live = all.filter((d) => !catalog.isArchived(d.id));
  const ctx: SearchContext = { collections: catalog.collections, userTags: (id) => catalog.meta(id).tags ?? [] };
  const allTags = useMemo(() => {
    const t = new Set<string>();
    for (const m of Object.values(catalog.userMeta)) for (const x of m.tags ?? []) t.add(x);
    return [...t].sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  }, [tick]);
  const archivedCount = all.length - live.length;
  const catCounts = useMemo(() => {
    const c: Partial<Record<CategoryId, number>> = {};
    for (const d of live) c[d.category] = (c[d.category] ?? 0) + 1;
    return c;
  }, [tick, live.length]);

  const shown = useMemo(() => {
    const byId = (ids: string[]) => ids.map((id) => catalog.get(id)).filter((d): d is FurnitureDefinition => !!d && !catalog.isArchived(d.id));
    const added = (d: FurnitureDefinition) => addedAt(d, catalog.isBuiltIn(d.id), catalog.collections);
    let list: FurnitureDefinition[];
    if (tab === 'fav') list = byId(s.favorites);
    else if (tab === 'recent') list = byId(s.recents);
    else if (tab === 'new') list = [...live].sort((a, b) => added(b) - added(a)).slice(0, NEW_LIMIT);
    else if (tab === 'builtin') list = live.filter((d) => catalog.isBuiltIn(d.id));
    else if (tab === 'custom') list = live.filter((d) => !catalog.isBuiltIn(d.id));
    else if (tab === 'archived') list = all.filter((d) => catalog.isArchived(d.id));
    else if (tab.startsWith('cat:')) list = live.filter((d) => d.category === tab.slice(4));
    else list = live;
    if (query?.trim()) list = list.filter((d) => matchesQuery(d, query, ctx));
    if (traits.length) list = list.filter((d) => matchesTraits(d, traits));
    if (tagFilter) list = list.filter((d) => catalog.meta(d.id).tags?.includes(tagFilter));
    if (sort === 'name') list = [...list].sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
    else if (sort === 'added') list = [...list].sort((a, b) => added(b) - added(a));
    return list;
  }, [tab, query, traits, tagFilter, sort, s.favorites, s.recents, tick]);
  const { limit: listLimit, sentinel: listSentinel, more: moreTiles } = useProgressive(shown.length, `${tab}|${query ?? ''}|${traits.join()}|${tagFilter ?? ''}|${sort}`);

  const place = (def: FurnitureDefinition, variant?: string) => {
    onClose();
    if (studio.state.mode !== 'edit') studio.setMode('edit');
    studio.setTool({ kind: 'select' });
    studio.startPlacing(def.id, variant);
  };
  const filtersOn = traits.length + (tagFilter ? 1 : 0) + (sort !== 'catalog' ? 1 : 0);
  const sheetDef = sheet ? catalog.get(sheet) : undefined;

  return (
    <div class="world collection" role="dialog" aria-modal="true" aria-label="家具收藏">
      <div class="world-head">
        <IconButton icon={I.mdiArrowLeft} label={series ? '回到系列' : '返回房間'} onClick={() => (series ? setSeries(null) : onClose())} />
        <Segmented label="檢視" value={view} onChange={changeView} options={[
          { value: 'furniture', icon: I.mdiSofaOutline, label: '家具' },
          { value: 'series', icon: I.mdiBookOpenPageVariantOutline, label: '家具系列' },
        ]} />
        <div class="grow" />
        {view === 'furniture' && (
          <>
            <IconButton icon={I.mdiMagnify} label="搜尋家具" active={query !== null} onClick={() => setQuery(query === null ? '' : null)} />
            <div class="pop-anchor" ref={filterRef}>
              <IconButton icon={I.mdiFilterVariant} label="篩選與排序" active={filterOpen || filtersOn > 0} onClick={() => setFilterOpen(!filterOpen)} />
              {filtersOn > 0 && <span class="badge-dot" aria-hidden="true">{filtersOn}</span>}
              {filterOpen && (
                <div class="popover pop-right filter-pop">
                  <Segmented label="排序" value={sort} onChange={setSort} options={[
                    { value: 'catalog', icon: I.mdiViewGridOutline, label: '預設排序' },
                    { value: 'added', icon: I.mdiNewBox, label: '最近新增' },
                    { value: 'name', text: 'あ', label: '名稱' },
                  ]} />
                  <div class="chip-row">
                    {TRAITS.map((t) => {
                      const on = traits.includes(t.id);
                      return (
                        <button type="button" key={t.id} class={`chip ${on ? 'is-on' : ''} ${t.reserved ? 'is-reserved' : ''}`} aria-pressed={on}
                          data-tip={t.reserved ? '只篩選資料，功能尚未啟用' : undefined}
                          onClick={() => setTraits(on ? traits.filter((x) => x !== t.id) : [...traits, t.id])}>
                          {t.label}
                        </button>
                      );
                    })}
                  </div>
                  {allTags.length > 0 && (
                    <div class="chip-row">
                      {allTags.map((t) => (
                        <button type="button" key={t} class={`chip ${tagFilter === t ? 'is-on' : ''}`} aria-pressed={tagFilter === t} onClick={() => setTagFilter(tagFilter === t ? null : t)}>
                          <Icon path={I.mdiTagOutline} size={14} />{t}
                        </button>
                      ))}
                    </div>
                  )}
                  {filtersOn > 0 && (
                    <div class="filter-foot">
                      <IconButton icon={I.mdiRestore} label="清除篩選" size="sm" onClick={() => { setTraits([]); setTagFilter(null); setSort('catalog'); }} />
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
        {!series && <PackImportButton onInstalled={(id) => {
          void loadUsage();
          setView('series');
          if (id && catalog.collection(id)) setSeries(id);
        }} />}
        {view === 'series' && !series && (
          <IconButton icon={I.mdiBookPlusOutline} label="新系列" tone="accent" onClick={async () => {
            const name = await dialogs.prompt({ value: '', placeholder: '系列名稱', ok: '建立' });
            if (!name) return;
            const c = await catalog.createCollection(name, '#e8a0b4');
            setSeries(c.id);
          }} />
        )}
      </div>

      {view === 'furniture' && (
        <>
          <div class="world-filters">
            {query !== null ? (
              <div class="search-box">
                <Icon path={I.mdiMagnify} size={20} />
                <input class="text-input" autoFocus value={query} placeholder="名稱、系列、標籤、尺寸、顏色" aria-label="搜尋家具"
                  onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
                <IconButton icon={I.mdiClose} label="清除搜尋" size="sm" tone="ghost" onClick={() => setQuery(null)} />
              </div>
            ) : (
              <div class="world-tabs" role="tablist">
                <Tab on={tab === 'all'} onClick={() => setTab('all')} icon={I.mdiViewGridOutline} label="全部家具" count={live.length} />
                <Tab on={tab === 'fav'} onClick={() => setTab('fav')} icon={I.mdiHeartOutline} label="最愛" />
                <Tab on={tab === 'recent'} onClick={() => setTab('recent')} icon={I.mdiHistory} label="最近使用" />
                <Tab on={tab === 'new'} onClick={() => setTab('new')} icon={I.mdiNewBox} label="最近新增" />
                <Tab on={tab === 'builtin'} onClick={() => setTab('builtin')} icon={I.mdiPackageVariantClosed} label="內建家具" />
                <Tab on={tab === 'custom'} onClick={() => setTab('custom')} icon={I.mdiHammerWrench} label="自訂家具" />
                <span class="tab-sep" />
                {CATEGORY_ORDER.filter((c) => catCounts[c]).map((c) => (
                  <Tab key={c} on={tab === `cat:${c}`} onClick={() => setTab(`cat:${c}`)} icon={FURNITURE_CATEGORY_ICON[c]} label={FURNITURE_CATEGORY_LABEL[c]} />
                ))}
                {archivedCount > 0 && (
                  <>
                    <span class="tab-sep" />
                    <Tab on={tab === 'archived'} onClick={() => setTab('archived')} icon={I.mdiArchiveOutline} label="封存" count={archivedCount} />
                  </>
                )}
              </div>
            )}
          </div>
          <div class="coll-grid">
            {shown.slice(0, listLimit).map((d) => (
              <CollectionTile
                key={d.id}
                def={d}
                fav={s.favorites.includes(d.id)}
                archived={tab === 'archived'}
                onOpen={() => setSheet(d.id)}
                onFavorite={() => studio.toggleFavorite(d.id)}
              />
            ))}
            {moreTiles && <span ref={listSentinel} class="list-sentinel" aria-hidden="true" />}
            {!shown.length && (
              <div class="world-empty" aria-label="沒有家具">
                <Icon path={query || traits.length || tagFilter ? I.mdiMagnify : tab === 'fav' ? I.mdiHeartOutline : tab === 'archived' ? I.mdiArchiveOutline : I.mdiSofaOutline} size={48} />
              </div>
            )}
          </div>
        </>
      )}

      {view === 'series' && !series && <SeriesGrid usage={usage} onOpen={setSeries} />}
      {view === 'series' && series && catalog.collection(series) && (
        <SeriesPage seriesId={series} usage={usage} onOpenFurniture={setSheet} onPlace={place} onClosed={() => setSeries(null)}
          onEnterRoom={async (id) => { await studio.openRoom(id); onClose(); }} />
      )}

      {sheetDef && (
        <FurnitureSheet
          def={sheetDef}
          use={usage.get(sheetDef.id)}
          onClose={() => setSheet(null)}
          onPlace={(v) => { setSheet(null); place(sheetDef, v); }}
          onOpenLab={() => { setSheet(null); onOpenLab(sheetDef.id); }}
          onOpenRoom={async (id) => { setSheet(null); await studio.openRoom(id); onClose(); }}
          onOpenSeries={(id) => { setSheet(null); setView('series'); setSeries(id); }}
          onDuplicated={(id) => setSheet(id)}
        />
      )}
    </div>
  );
}

function Tab({ on, onClick, icon, label, count }: { on: boolean; onClick: () => void; icon: string; label: string; count?: number }) {
  return (
    <button type="button" role="tab" aria-selected={on} class={`world-tab ${on ? 'is-on' : ''}`} onClick={onClick} aria-label={label} data-tip={label}>
      <Icon path={icon} size={20} />
      {count ? <span class="tab-count">{count}</span> : null}
    </button>
  );
}
