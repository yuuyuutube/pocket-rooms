/**
 * MY WORLD: the private album of rooms. Covers are the main visual; one tap enters a room.
 * Filters: all, favourites, recently used, user categories, uncategorised, archived.
 * Management lives in the room sheet (…), creation in the new room sheet.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useDismiss, useStudio } from './hooks';
import { Icon, IconButton, Segmented } from './components/controls';
import { dialogs } from './components/overlays';
import { assetUrl } from '../data/assets';
import { kvGet, kvSet, worldName } from '../data/db';
import { roomCategories, type RoomCategory } from '../data/roomCategories';
import type { RoomMeta } from '../data/repo';
import * as I from './icons';
import { BackupButton, DataPanel } from './WorldBackup';
import { PhotoAlbum } from './photos/PhotoAlbum';
import { RoomSheet } from './world/RoomSheet';
import { NewRoomSheet } from './world/NewRoomSheet';
import { CategoryEditor } from './world/CategoryEditor';
import { SizeGlyph, categoryIcon } from './world/common';

type Filter = 'all' | 'fav' | 'recent' | 'none' | 'archived' | `cat:${string}`;
type Sort = 'updated' | 'created' | 'name';
const RECENT_LIMIT = 12;

export function WorldPanel({ onClose, coverTick }: { onClose: () => void; coverTick: number }) {
  const [s, studio] = useStudio();
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [categories, setCategories] = useState<RoomCategory[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('updated');
  const [query, setQuery] = useState<string | null>(null);
  const [sheet, setSheet] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editingCats, setEditingCats] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [album, setAlbum] = useState(false);
  const [data, setData] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);
  useDismiss(sortOpen, sortRef, () => setSortOpen(false));

  const loadCategories = async () => setCategories(await roomCategories.list());
  useEffect(() => {
    void studio.refreshRooms();
    void loadCategories();
    void kvGet<Sort>('worldSort', 'updated').then((v) => setSort(['updated', 'created', 'name'].includes(v) ? v : 'updated'));
  }, []);
  const changeSort = (v: Sort) => { setSort(v); setSortOpen(false); void kvSet('worldSort', v); };

  useEffect(() => {
    let alive = true;
    (async () => {
      const out: Record<string, string> = {};
      for (const r of s.rooms) {
        const url = (r.thumbnail && (await assetUrl(r.thumbnail))) || (await kvGet<string | null>(`thumb:${r.id}`, null));
        if (url) out[r.id] = url;
      }
      if (alive) setThumbs(out);
    })();
    return () => { alive = false; };
  }, [s.rooms, coverTick]);

  const busy = creating || editingCats || !!sheet || sortOpen || album || data;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || dialogs.isOpen() || busy) return;
      if (query !== null) setQuery(null);
      else onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [busy, query]);

  const catIds = useMemo(() => new Set(categories.map((c) => c.id)), [categories]);
  const live = s.rooms.filter((r) => !r.archived);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of live) if (r.categoryId && catIds.has(r.categoryId)) c[r.categoryId] = (c[r.categoryId] ?? 0) + 1;
    return c;
  }, [s.rooms, catIds]);

  const shown = useMemo(() => {
    let list: RoomMeta[];
    if (filter === 'archived') list = s.rooms.filter((r) => r.archived);
    else if (filter === 'fav') list = live.filter((r) => r.favorite);
    else if (filter === 'recent') list = live.filter((r) => r.lastOpenedAt).sort((a, b) => b.lastOpenedAt! - a.lastOpenedAt!).slice(0, RECENT_LIMIT);
    else if (filter === 'none') list = live.filter((r) => !r.categoryId || !catIds.has(r.categoryId));
    else if (filter.startsWith('cat:')) list = live.filter((r) => r.categoryId === filter.slice(4));
    else list = live;
    const q = query?.trim().toLowerCase();
    if (q) list = list.filter((r) => r.name.toLowerCase().includes(q) || r.tags.some((t) => t.toLowerCase().includes(q)));
    if (filter === 'recent') return list;
    const by = sort === 'name' ? (a: RoomMeta, b: RoomMeta) => a.name.localeCompare(b.name, 'zh-Hant')
      : sort === 'created' ? (a: RoomMeta, b: RoomMeta) => b.createdAt - a.createdAt
        : (a: RoomMeta, b: RoomMeta) => b.updatedAt - a.updatedAt;
    return [...list].sort(by);
  }, [s.rooms, filter, sort, query, catIds]);

  const open = async (id: string) => {
    await studio.openRoom(id);
    onClose();
  };
  const retakeCover = async (id: string) => {
    setSheet(null);
    await studio.openRoom(id);
    onClose();
    studio.setPhoto(true);
  };
  const sheetMeta = sheet ? s.rooms.find((r) => r.id === sheet) : undefined;
  const archivedCount = s.rooms.length - live.length;

  return (
    <div class="world" role="dialog" aria-modal="true" aria-label="我的房間們">
      <div class="world-head">
        <IconButton icon={I.mdiArrowLeft} label="返回房間" onClick={onClose} />
        {worldName() && <span class="world-badge" data-tip="測試世界"><Icon path={I.mdiTestTube} size={18} />{worldName()}</span>}
        <div class="grow" />
        <IconButton icon={I.mdiMagnify} label="搜尋房間" active={query !== null} onClick={() => setQuery(query === null ? '' : null)} />
        <div class="pop-anchor" ref={sortRef}>
          <IconButton icon={I.mdiSort} label="排序" active={sortOpen} onClick={() => setSortOpen(!sortOpen)} />
          {sortOpen && (
            <div class="popover pop-right sort-pop">
              <Segmented label="排序" value={sort} onChange={changeSort} options={[
                { value: 'updated', icon: I.mdiClockOutline, label: '最後修改' },
                { value: 'created', icon: I.mdiCalendarOutline, label: '建立日期' },
                { value: 'name', text: 'あ', label: '名稱' },
              ]} />
            </div>
          )}
        </div>
        <IconButton icon={I.mdiImageAlbum} label="相簿" onClick={() => setAlbum(true)} />
        <BackupButton onOpen={() => setData(true)} />
        <IconButton icon={I.mdiHomePlusOutline} label="新房間" tone="accent" onClick={() => setCreating(true)} />
      </div>

      <div class="world-filters">
        {query !== null ? (
          <div class="search-box">
            <Icon path={I.mdiMagnify} size={20} />
            <input class="text-input" autoFocus value={query} placeholder="房間名稱或標籤" aria-label="搜尋房間"
              onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
            <IconButton icon={I.mdiClose} label="清除搜尋" size="sm" tone="ghost" onClick={() => setQuery(null)} />
          </div>
        ) : (
          <div class="world-tabs" role="tablist">
            <FilterTab on={filter === 'all'} onClick={() => setFilter('all')} icon={I.mdiViewGridOutline} label="全部房間" count={live.length} />
            <FilterTab on={filter === 'fav'} onClick={() => setFilter('fav')} icon={I.mdiHeartOutline} label="最愛" />
            <FilterTab on={filter === 'recent'} onClick={() => setFilter('recent')} icon={I.mdiHistory} label="最近使用" />
            <span class="tab-sep" />
            {categories.map((c) => (
              <FilterTab key={c.id} on={filter === `cat:${c.id}`} onClick={() => setFilter(`cat:${c.id}`)} icon={categoryIcon(c)} label={c.name} text={c.name} count={counts[c.id]} />
            ))}
            <FilterTab on={filter === 'none'} onClick={() => setFilter('none')} icon={I.mdiShapeOutline} label="未分類" text="未分類" />
            <IconButton icon={I.mdiPencilOutline} label="編輯分類" size="sm" tone="ghost" onClick={() => setEditingCats(true)} />
            {archivedCount > 0 && (
              <FilterTab on={filter === 'archived'} onClick={() => setFilter('archived')} icon={I.mdiArchiveOutline} label="封存" count={archivedCount} />
            )}
          </div>
        )}
      </div>

      <div class="world-grid">
        {shown.map((r) => (
          <RoomCard
            key={r.id}
            meta={r}
            thumb={thumbs[r.id]}
            current={r.id === s.room.id}
            category={categories.find((c) => c.id === r.categoryId)}
            onOpen={() => void open(r.id)}
            onMore={() => setSheet(r.id)}
            onFavorite={() => void studio.updateRoomMeta(r.id, { favorite: !r.favorite })}
          />
        ))}
        {!shown.length && (
          <div class="world-empty" aria-label="沒有房間">
            <Icon path={filter === 'fav' ? I.mdiHeartOutline : filter === 'archived' ? I.mdiArchiveOutline : I.mdiHomeOutline} size={48} />
          </div>
        )}
      </div>

      {sheetMeta && (
        <RoomSheet
          meta={sheetMeta}
          thumb={thumbs[sheetMeta.id]}
          categories={categories}
          onClose={() => setSheet(null)}
          onEnter={() => { setSheet(null); void open(sheetMeta.id); }}
          onRetakeCover={() => void retakeCover(sheetMeta.id)}
        />
      )}
      {data && <DataPanel onClose={() => setData(false)} />}
      {album && <PhotoAlbum onClose={() => setAlbum(false)} onCoverChanged={() => void studio.refreshRooms()} />}
      {creating && (
        <NewRoomSheet
          categories={categories}
          defaultCategory={filter.startsWith('cat:') ? filter.slice(4) : undefined}
          onClose={() => setCreating(false)}
          onCreated={(room, enter) => {
            setCreating(false);
            if (enter && room.id === studio.state.room.id) onClose();
            else if (enter) void open(room.id);
          }}
        />
      )}
      {editingCats && (
        <CategoryEditor categories={categories} counts={counts} onChange={loadCategories} onClose={() => setEditingCats(false)} />
      )}
    </div>
  );
}

function FilterTab({ on, onClick, icon, label, text, count }: { on: boolean; onClick: () => void; icon: string; label: string; text?: string; count?: number }) {
  return (
    <button type="button" role="tab" aria-selected={on} class={`world-tab ${on ? 'is-on' : ''} ${text ? 'has-text' : ''}`} onClick={onClick}
      aria-label={label} data-tip={text ? undefined : label}>
      <Icon path={icon} size={20} />
      {text && <span>{text}</span>}
      {count ? <span class="tab-count">{count}</span> : null}
    </button>
  );
}

function RoomCard({ meta, thumb, current, category, onOpen, onMore, onFavorite }: {
  meta: RoomMeta; thumb?: string; current: boolean; category?: RoomCategory;
  onOpen: () => void; onMore: () => void; onFavorite: () => void;
}) {
  return (
    <div class={`room-card ${current ? 'is-current' : ''} ${meta.archived ? 'is-archived' : ''}`}>
      <button type="button" class="room-card-main" onClick={onOpen} aria-label={`進入 ${meta.name}`}>
        <div class="room-thumb">
          {thumb ? <img src={thumb} alt="" draggable={false} loading="lazy" /> : <SizeGlyph w={meta.size.w} d={meta.size.d} />}
        </div>
        <div class="room-card-name">{meta.name}</div>
        <div class="room-card-meta">
          {category && <span class="meta-cat" data-tip={category.name}><Icon path={categoryIcon(category)} size={14} /></span>}
          <span>{meta.size.w}×{meta.size.d}</span>
          <span class="meta-count"><Icon path={I.mdiSofaOutline} size={14} />{meta.count}</span>
          {meta.snapshots > 0 && <span class="meta-count" data-tip="快照"><Icon path={I.mdiBackupRestore} size={14} />{meta.snapshots}</span>}
          {meta.tags.slice(0, 2).map((t) => <span class="meta-tag" key={t}>{t}</span>)}
        </div>
      </button>
      <button type="button" class={`room-fav ${meta.favorite ? 'is-on' : ''}`} aria-pressed={meta.favorite} aria-label={meta.favorite ? '取消最愛' : '設為最愛'} onClick={onFavorite}>
        <Icon path={meta.favorite ? I.mdiHeart : I.mdiHeartOutline} size={20} />
      </button>
      <div class="room-card-menu">
        <IconButton icon={I.mdiDotsHorizontal} label="房間資訊與管理" size="sm" tone="ghost" onClick={onMore} />
      </div>
      {current && <span class="current-pip" aria-hidden="true"><Icon path={I.mdiPencil} size={14} /></span>}
    </div>
  );
}
