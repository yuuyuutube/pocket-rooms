/**
 * Series catalog: series covers, and one series' page (hero, demo room, furniture grouped by
 * category, variants, place directly into the current room, arrange members).
 */
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useStudio } from '../hooks';
import { Icon, IconButton, Segmented, TextButton } from '../components/controls';
import { dialogs, toast } from '../components/overlays';
import * as I from '../icons';
import type { CategoryId, CollectionDef, FurnitureDefinition } from '../../model/types';
import { assetUrl } from '../../data/assets';
import type { UsageIndex } from '../../data/furnitureUsage';
import { FURNITURE_CATEGORY_LABEL, addedAt, matchesQuery } from '../../data/furnitureSearch';
import { moveMember } from '../../model/collection';
import type { RoomMeta } from '../../data/repo';
import { formatDate } from '../world/common';
import { CATEGORY_ORDER, CollectionTile, FURNITURE_CATEGORY_ICON, FurnitureThumb, demoRoomOf, roomCoverUrl } from './shared';
import { SeriesEditSheet } from './SeriesEditSheet';
import { PosterSheet } from './PosterSheet';
import { PackExportSheet } from './PackExportSheet';
import { loadInstalledPacks, packOfSeries, type InstalledPack } from '../../data/packs';

export interface SeriesImages { cover?: string; demo?: string; demoRoom?: RoomMeta }

export function useSeriesImages(c: CollectionDef, members: readonly FurnitureDefinition[], usage: UsageIndex): SeriesImages {
  const [s] = useStudio();
  const [out, setOut] = useState<SeriesImages>({});
  const demoRoom = demoRoomOf(c, members, usage, s.rooms);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const cover = c.cover ? await assetUrl(c.cover) : undefined;
      const demo = demoRoom ? await roomCoverUrl(demoRoom) : undefined;
      if (alive) setOut({ cover, demo, demoRoom });
    })();
    return () => { alive = false; };
  }, [c.cover, demoRoom?.id, demoRoom?.thumbnail]);
  return out;
}

function Mosaic({ members }: { members: readonly FurnitureDefinition[] }) {
  return (
    <div class={`series-mosaic ${members.length <= 2 ? 'is-row' : ''} ${members.length === 1 ? 'is-one' : ''}`} aria-hidden="true">
      {members.slice(0, 4).map((d) => <span key={d.id}><FurnitureThumb def={d} /></span>)}
    </div>
  );
}

/** Series art: cover image, else the demo room, else a furniture mosaic. */
export function SeriesArt({ c, members, images }: { c: CollectionDef; members: readonly FurnitureDefinition[]; images: SeriesImages }) {
  const src = images.cover ?? images.demo;
  return (
    <div class="series-art" style={{ '--series': c.color }}>
      {src ? <img src={src} alt="" draggable={false} loading="lazy" /> : <Mosaic members={members} />}
    </div>
  );
}

export function SeriesGrid({ usage, onOpen }: { usage: UsageIndex; onOpen: (id: string) => void }) {
  const [, studio] = useStudio();
  const [archived, setArchived] = useState(false);
  const list = studio.catalog.collections.filter((c) => !!c.archived === archived);
  const archivedCount = studio.catalog.collections.filter((c) => c.archived).length;
  return (
    <>
      {archivedCount > 0 && (
        <div class="world-filters">
          <div class="world-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={!archived} class={`world-tab ${!archived ? 'is-on' : ''}`} aria-label="家具系列" data-tip="家具系列" onClick={() => setArchived(false)}>
              <Icon path={I.mdiBookOpenPageVariantOutline} size={20} />
            </button>
            <button type="button" role="tab" aria-selected={archived} class={`world-tab ${archived ? 'is-on' : ''}`} aria-label="封存的系列" data-tip="封存的系列" onClick={() => setArchived(true)}>
              <Icon path={I.mdiArchiveOutline} size={20} /><span class="tab-count">{archivedCount}</span>
            </button>
          </div>
        </div>
      )}
      <div class="series-grid">
        {list.map((c) => <SeriesCard key={c.id} c={c} usage={usage} onOpen={() => onOpen(c.id)} />)}
        {!list.length && <div class="world-empty"><Icon path={I.mdiBookOpenPageVariantOutline} size={48} /></div>}
      </div>
    </>
  );
}

function SeriesCard({ c, usage, onOpen }: { c: CollectionDef; usage: UsageIndex; onOpen: () => void }) {
  const [s, studio] = useStudio();
  const members = studio.catalog.seriesItems(c.id);
  const images = useSeriesImages(c, members, usage);
  const favs = members.filter((d) => s.favorites.includes(d.id)).length;
  return (
    <button type="button" class={`series-card ${c.archived ? 'is-archived' : ''}`} style={{ '--series': c.color }} onClick={onOpen} aria-label={c.name}>
      <SeriesArt c={c} members={members} images={images} />
      <span class="series-card-text">
        {c.subtitle && <span class="series-sub">{c.subtitle}</span>}
        <span class="series-name">{c.name}</span>
        <span class="series-meta">
          <span><Icon path={I.mdiSofaOutline} size={14} />{members.length}</span>
          {favs > 0 && <span><Icon path={I.mdiHeart} size={14} />{favs}</span>}
          {c.version && <span>v{c.version}</span>}
        </span>
      </span>
    </button>
  );
}

type PageFilter = 'all' | 'fav' | 'new';

export function SeriesPage({ seriesId, usage, onOpenFurniture, onPlace, onEnterRoom, onClosed }: {
  seriesId: string; usage: UsageIndex; onOpenFurniture: (id: string) => void;
  onPlace: (d: FurnitureDefinition) => void; onEnterRoom: (roomId: string) => void; onClosed: () => void;
}) {
  const [s, studio] = useStudio();
  const catalog = studio.catalog;
  const c = catalog.collection(seriesId)!;
  const [filter, setFilter] = useState<PageFilter>('all');
  const [arranging, setArranging] = useState(false);
  const [editing, setEditing] = useState(false);
  const [poster, setPoster] = useState(false);
  const [picking, setPicking] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [pack, setPack] = useState<InstalledPack | undefined>();
  useEffect(() => { void loadInstalledPacks().then((all) => setPack(packOfSeries(all, seriesId))); }, [seriesId, c.version]);
  const members = catalog.seriesItems(seriesId);
  const images = useSeriesImages(c, members, usage);
  const favs = members.filter((d) => s.favorites.includes(d.id));

  const shown = filter === 'fav' ? favs
    : filter === 'new' ? [...members].sort((a, b) => addedAt(b, catalog.isBuiltIn(b.id), catalog.collections) - addedAt(a, catalog.isBuiltIn(a.id), catalog.collections)).slice(0, 12)
      : members;
  const groups = useMemo(() => {
    const m = new Map<CategoryId, FurnitureDefinition[]>();
    for (const d of shown) (m.get(d.category) ?? m.set(d.category, []).get(d.category)!).push(d);
    return CATEGORY_ORDER.filter((k) => m.has(k)).map((k) => [k, m.get(k)!] as const);
  }, [shown]);
  const hasNew = members.some((d) => !catalog.isBuiltIn(d.id));

  const move = (id: string, delta: -1 | 1) => void catalog.saveCollection(moveMember(c, catalog.seriesItems(seriesId, true), id, delta));
  const remove = async (d: FurnitureDefinition) => {
    const primary = d.collectionId === seriesId;
    const ok = await dialogs.confirm({ message: primary ? `「${d.name}」移到「我的家具」。家具本身不會被刪除。` : `從這個系列移除「${d.name}」？家具本身不會被刪除。`, ok: '移除' });
    if (ok && (await catalog.removeFromSeries(seriesId, d.id))) toast('已移除');
  };
  const release = c.releasedAt ?? c.createdAt;
  // the hero shows the cover (or the demo room when there is no cover); the demo room gets its own frame only next to a cover
  const demoSrc = images.cover ? images.demo : undefined;

  return (
    <div class="series-page" style={{ '--series': c.color }}>
      <header class="series-hero">
        <SeriesArt c={c} members={members} images={images} />
        <div class="series-hero-text">
          {c.subtitle && <span class="series-sub">{c.subtitle}</span>}
          <h2 class="series-title">{c.name}</h2>
          {c.description && <p class="series-desc">{c.description}</p>}
          <div class="series-meta">
            <span data-tip="家具數量"><Icon path={I.mdiSofaOutline} size={16} />{members.length}</span>
            {favs.length > 0 && <span data-tip="最愛"><Icon path={I.mdiHeart} size={16} />{favs.length}</span>}
            {release && <span data-tip="發行日期"><Icon path={I.mdiCalendarOutline} size={16} />{formatDate(release)}</span>}
            {pack ? <span data-tip={`家具包 ${pack.name}・${pack.history.length > 1 ? `更新 ${pack.history.length - 1} 次` : '已安裝'}`}><Icon path={I.mdiPackageVariantClosed} size={16} />v{pack.version}</span>
              : c.version && <span data-tip="系列版本">v{c.version}</span>}
            {c.creator && <span data-tip="創作者"><Icon path={I.mdiAccountOutline} size={16} />{c.creator}</span>}
          </div>
          <div class="series-actions">
            <IconButton icon={I.mdiImageArea} label="系列型錄海報" onClick={() => setPoster(true)} />
            <IconButton icon={I.mdiPencilOutline} label="系列設定" onClick={() => setEditing(true)} />
            <IconButton icon={I.mdiTrayArrowUp} label="匯出家具包" onClick={() => setExporting(true)} />
            {!c.builtIn && <IconButton icon={I.mdiPlusCircleOutline} label="加入家具" onClick={() => setPicking(true)} />}
            <IconButton icon={I.mdiArrowUpDown} label="整理家具順序" active={arranging} onClick={() => { setArranging(!arranging); setFilter('all'); }} />
          </div>
        </div>
      </header>

      {demoSrc && images.demoRoom && (
        <button type="button" class="series-demo" onClick={() => onEnterRoom(images.demoRoom!.id)}
          aria-label={`進入示範房間 ${images.demoRoom.name}`} data-tip={images.demoRoom.name}>
          <img src={demoSrc} alt="" draggable={false} loading="lazy" />
        </button>
      )}

      {!arranging && (favs.length > 0 || hasNew) && (
        <div class="series-filter">
          <Segmented label="顯示" value={filter} onChange={setFilter} options={[
            { value: 'all', icon: I.mdiViewGridOutline, label: '全部' },
            ...(favs.length ? [{ value: 'fav' as const, icon: I.mdiHeartOutline, label: '最愛' }] : []),
            ...(hasNew ? [{ value: 'new' as const, icon: I.mdiNewBox, label: '最近新增' }] : []),
          ]} />
        </div>
      )}

      {arranging ? (
        <div class="coll-grid is-arranging">
          {members.map((d, i) => (
            <CollectionTile key={d.id} def={d} onOpen={() => onOpenFurniture(d.id)}>
              <div class="arrange-tools">
                <IconButton icon={I.mdiChevronLeft} label="往前" size="sm" disabled={i === 0} onClick={() => move(d.id, -1)} />
                {catalog.canRemoveFromSeries(seriesId, d.id) && <IconButton icon={I.mdiClose} label="從系列移除" size="sm" tone="danger" onClick={() => void remove(d)} />}
                <IconButton icon={I.mdiChevronRight} label="往後" size="sm" disabled={i === members.length - 1} onClick={() => move(d.id, 1)} />
              </div>
            </CollectionTile>
          ))}
        </div>
      ) : (
        <div class="series-groups">{groups.map(([cat, defs]) => (
          <section class="series-group" key={cat} aria-label={FURNITURE_CATEGORY_LABEL[cat]}>
            <div class="sec-head" data-tip={FURNITURE_CATEGORY_LABEL[cat]}>
              <Icon path={FURNITURE_CATEGORY_ICON[cat]} size={20} /><span class="sec-count">{defs.length}</span>
            </div>
            <div class="coll-grid is-inline">
              {defs.map((d) => (
                <CollectionTile key={d.id} def={d} swatches fav={s.favorites.includes(d.id)}
                  onOpen={() => onOpenFurniture(d.id)} onFavorite={() => studio.toggleFavorite(d.id)} onPlace={s.sandbox ? undefined : () => onPlace(d)} />
              ))}
            </div>
          </section>
        ))}</div>
      )}
      {!members.length && (
        <div class="world-empty">
          {c.builtIn ? <Icon path={I.mdiSofaOutline} size={48} /> : (
            <TextButton tone="accent" onClick={() => setPicking(true)}><Icon path={I.mdiPlusCircleOutline} size={18} />加入家具</TextButton>
          )}
        </div>
      )}

      {editing && <SeriesEditSheet c={c} members={members} usage={usage} onClose={() => setEditing(false)} onGone={() => { setEditing(false); onClosed(); }} />}
      {poster && <PosterSheet c={c} members={members} images={images} onClose={() => setPoster(false)} />}
      {exporting && <PackExportSheet c={c} members={members} usage={usage} onClose={() => setExporting(false)} />}
      {picking && <FurniturePicker exclude={new Set(catalog.seriesItems(seriesId, true).map((d) => d.id))} onClose={() => setPicking(false)}
        onPick={async (ids) => { await catalog.addToSeries(seriesId, ids); setPicking(false); toast(`已加入 ${ids.length} 件`); }} />}
    </div>
  );
}

/** Multi-select furniture picker (custom check marks, mouse and touch). */
function FurniturePicker({ exclude, onClose, onPick }: { exclude: Set<string>; onClose: () => void; onPick: (ids: string[]) => void }) {
  const [, studio] = useStudio();
  const catalog = studio.catalog;
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const ctx = { collections: catalog.collections, userTags: (id: string) => catalog.meta(id).tags ?? [] };
  const list = catalog.list().filter((d) => !exclude.has(d.id) && matchesQuery(d, query, ctx));
  const toggle = (id: string) => setChosen((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  return (
    <div class="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => { if (e.key === 'Escape' && !dialogs.isOpen()) { e.stopPropagation(); onClose(); } }}>
      <div class="sheet picker-sheet" role="dialog" aria-modal="true" aria-label="加入家具" tabIndex={-1}>
        <div class="sheet-head">
          <div class="search-box">
            <Icon path={I.mdiMagnify} size={20} />
            <input class="text-input" autoFocus value={query} placeholder="名稱、系列、標籤" aria-label="搜尋家具" onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
          </div>
          <IconButton icon={I.mdiClose} label="關閉" tone="ghost" onClick={onClose} />
        </div>
        <div class="sheet-body">
          <div class="coll-grid is-picker">
            {list.map((d) => {
              const on = chosen.includes(d.id);
              return (
                <CollectionTile key={d.id} def={d} onOpen={() => toggle(d.id)}>
                  <span class={`pick-mark ${on ? 'is-on' : ''}`} aria-hidden="true"><Icon path={on ? I.mdiCheckboxMarked : I.mdiCheckboxBlankOutline} size={20} /></span>
                </CollectionTile>
              );
            })}
          </div>
        </div>
        <div class="sheet-foot picker-foot">
          <TextButton tone="accent" disabled={!chosen.length} onClick={() => onPick(chosen)}><Icon path={I.mdiPlusCircleOutline} size={18} />加入 {chosen.length || ''}</TextButton>
        </div>
      </div>
    </div>
  );
}
