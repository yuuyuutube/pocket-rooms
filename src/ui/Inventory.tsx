/**
 * Inventory drawer. Icon tabs, thumbnail-only tiles (names live in tooltips / aria labels).
 * Tap or click a tile to start placing; drag a tile up into the room to drop it directly
 * (works with mouse and touch). Rows scroll horizontally so an upward drag means "take out".
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import type { CategoryId, FurnitureDefinition } from '../model/types';
import { floorList, wallList, type FloorMaterial, type WallMaterial } from '../art/materials';
import { useStudio } from './hooks';
import { Icon, IconButton } from './components/controls';
import { materialThumb, useFurnitureThumb } from './thumbs';
import { useProgressive } from './progressive';
import { memo } from 'preact/compat';
import * as I from './icons';
import type { FloorBrush, Studio } from '../studio/studio';
import { EXTERIORS, type ExteriorDefinition } from '../content/exteriors';
import { CURRENT_RELEASE } from '../content/releases';
import { exteriorThumb } from '../art/exterior';
import { BlueprintCover, blueprintLibrary, useBlueprints } from './blueprints/common';

type TabId = 'all' | 'new' | 'exterior' | 'recent' | 'fav' | Exclude<CategoryId, 'rug'> | 'floor' | 'wallpaper' | 'series' | 'blueprints';

const TABS: Array<{ id: TabId; icon: string; label: string }> = [
  { id: 'all', icon: I.mdiViewGridOutline, label: '全部' },
  { id: 'new', icon: I.mdiNewBox, label: '新品 NEW' },
  { id: 'recent', icon: I.mdiHistory, label: '最近使用' },
  { id: 'fav', icon: I.mdiHeart, label: '最愛' },
  { id: 'table', icon: I.mdiTableChair, label: '桌椅' },
  { id: 'sofa', icon: I.mdiSofaOutline, label: '沙發' },
  { id: 'bed', icon: I.mdiBedOutline, label: '床具' },
  { id: 'storage', icon: I.mdiDresserOutline, label: '收納' },
  { id: 'plant', icon: I.mdiSprout, label: '植物' },
  { id: 'light', icon: I.mdiLampOutline, label: '燈具' },
  { id: 'food', icon: I.mdiCupcake, label: '食物與飲料' },
  { id: 'appliance', icon: I.mdiTelevisionClassic, label: '電器' },
  { id: 'small', icon: I.mdiTeddyBear, label: '小物' },
  { id: 'wall', icon: I.mdiImageFrame, label: '壁掛' },
  { id: 'block', icon: I.mdiCubeOutline, label: '積木' },
  { id: 'blueprints', icon: I.mdiLayersTripleOutline, label: '藍圖' },
  { id: 'floor', icon: I.mdiFloorPlan, label: '地板' },
  { id: 'wallpaper', icon: I.mdiWallpaper, label: '壁紙' },
  { id: 'exterior', icon: I.mdiForestOutline, label: '房間外景' },
  { id: 'series', icon: I.mdiShape, label: '主題系列' },
];

const CATEGORY_LABEL: Record<CategoryId, string> = {
  table: '桌椅', sofa: '沙發', bed: '床具', storage: '收納', plant: '植物', light: '燈具',
  food: '食物與飲料', appliance: '電器', small: '小物', wall: '壁掛', rug: '地毯 地板', block: '積木',
};

let lastBrush: FloorBrush = 'brush';

export function Inventory({ open, onToggle, onCollection }: { open: boolean; onToggle: (v: boolean) => void; onCollection?: () => void }) {
  const [s, studio] = useStudio();
  const [tab, setTab] = useState<TabId>('all');
  const [series, setSeries] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const gridRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const defs = studio.catalog.list();

  useEffect(() => {
    if (gridRef.current) gridRef.current.scrollLeft = 0;
  }, [tab, series, query]);
  useEffect(() => {
    if (searching) setTimeout(() => searchRef.current?.focus(), 20);
  }, [searching]);

  const items = useMemo((): { furniture: FurnitureDefinition[]; floors?: FloorMaterial[]; walls?: WallMaterial[]; exteriors?: readonly ExteriorDefinition[] } => {
    const q = query.trim().toLowerCase();
    if (searching && q) {
      return {
        furniture: defs.filter((d) => `${d.name} ${d.tags.join(' ')} ${CATEGORY_LABEL[d.category]} ${d.description ?? ''}`.toLowerCase().includes(q)),
        floors: floorList().filter((m) => m.name.toLowerCase().includes(q)),
        walls: wallList().filter((m) => m.name.toLowerCase().includes(q)),
        exteriors: EXTERIORS.filter((e) => `${e.name} ${e.tags.join(' ')}`.includes(q)),
      };
    }
    const byId = (ids: string[]) => ids.map((id) => studio.catalog.get(id)).filter((d): d is FurnitureDefinition => !!d);
    switch (tab) {
      case 'all': return { furniture: defs };
      case 'new': return { furniture: byId(CURRENT_RELEASE.furniture), exteriors: EXTERIORS.filter((e) => CURRENT_RELEASE.exteriors.includes(e.id)) };
      case 'exterior': return { furniture: [], exteriors: EXTERIORS };
      case 'recent': return { furniture: byId(s.recents) };
      case 'fav': return { furniture: byId(s.favorites) };
      case 'floor': return { furniture: defs.filter((d) => d.category === 'rug'), floors: floorList() };
      case 'wallpaper': return { furniture: [], walls: wallList() };
      case 'series': {
        // same member list (order + extra members) as the series catalog
        const id = (series && studio.catalog.liveCollections().some((c) => c.id === series) ? series : undefined) ?? studio.catalog.liveCollections()[0]?.id;
        return { furniture: id ? studio.catalog.seriesItems(id) : [], exteriors: EXTERIORS.filter((e) => e.collectionId === id) };
      }
      default: return { furniture: defs.filter((d) => d.category === tab) };
    }
  }, [tab, series, query, searching, s.recents, s.favorites, defs]);

  const tool = s.tool;
  const { limit, sentinel, more } = useProgressive(items.furniture.length, `${tab}|${series ?? ''}|${searching ? query : ''}`);
  const empty = !items.furniture.length && !items.floors?.length && !items.walls?.length && !items.exteriors?.length && tab !== 'exterior' && !(tab === 'blueprints' && !searching);
  const emptyIcon = searching ? I.mdiMagnify : TABS.find((t) => t.id === tab)?.icon ?? I.mdiViewGridOutline;

  // mouse wheel scrolls the horizontal rows
  const onWheel = (e: WheelEvent) => {
    const g = gridRef.current;
    if (!g || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    g.scrollLeft += e.deltaY;
  };

  return (
    <div ref={rootRef} class={`inventory ${open ? 'is-open' : 'is-closed'}`} onWheel={onWheel}>
      <div class="inv-tabs">
        <div class="inv-tab-scroll" role="tablist">
          {searching ? (
            <div class="search-box">
              <Icon path={I.mdiMagnify} size={20} />
              <input
                ref={searchRef}
                class="text-input"
                value={query}
                maxLength={30}
                aria-label="搜尋"
                onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
                onKeyDown={(e) => e.key === 'Escape' && (setSearching(false), setQuery(''))}
              />
            </div>
          ) : (
            TABS.map((t) => (
              <button
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                aria-label={t.label}
                data-tip={t.label}
                class={`inv-tab ${tab === t.id ? 'is-on' : ''}`}
                onClick={() => { setTab(t.id); onToggle(true); }}
              >
                <Icon path={t.icon} size={22} />
              </button>
            ))
          )}
        </div>
        {onCollection && !searching && <IconButton class="inv-collection" icon={I.mdiBookshelf} label="家具收藏圖鑑" size="sm" tone="ghost" onClick={onCollection} />}
        <IconButton
          icon={searching ? I.mdiClose : I.mdiMagnify}
          label={searching ? '關閉搜尋' : '搜尋'}
          size="sm"
          tone="ghost"
          onClick={() => { setSearching(!searching); setQuery(''); onToggle(true); }}
        />
        <IconButton icon={open ? I.mdiChevronDown : I.mdiChevronUp} label={open ? '收起' : '展開'} size="sm" tone="ghost" onClick={() => onToggle(!open)} />
      </div>
      {open && (
        <div class="inv-body">
          {tab === 'series' && !searching && (
            <div class="series-row">
              {studio.catalog.liveCollections().map((c, _i, list) => {
                const on = (series && list.some((x) => x.id === series) ? series : list[0]?.id) === c.id;
                return (
                  <button type="button" class={`chip ${on ? 'is-on' : ''}`} onClick={() => setSeries(c.id)} aria-pressed={on}>
                    <span class="chip-dot" style={{ background: c.color }} />
                    {c.name}
                  </button>
                );
              })}
            </div>
          )}
          <div ref={gridRef} class={`inv-grid ${tab === 'series' && !searching ? 'is-short' : ''}`}>
            {tab === 'exterior' && !searching && <button type="button" class={`tile ${!s.room.environmentSettings.exterior ? 'is-active' : ''}`} aria-label="純色背景" data-tip="純色背景" onClick={() => studio.setExterior()}><Icon path={I.mdiPaletteSwatchOutline} size={32} /></button>}
            {tab === 'blueprints' && !searching && <BlueprintTiles studio={studio} />}
            {empty && (
              <div class="inv-empty" aria-hidden="true">
                <Icon path={emptyIcon} size={40} />
              </div>
            )}
            {items.furniture.slice(0, limit).map((d) => (
              <FurnitureTile
                key={d.id}
                def={d}
                studio={studio}
                inventory={rootRef}
                active={tool.kind === 'place' && tool.defId === d.id}
                fav={s.favorites.includes(d.id)}
              />
            ))}
            {more && <span ref={sentinel} class="list-sentinel" aria-hidden="true" />}
            {items.floors?.map((m) => (
              <MaterialTile
                key={m.id}
                m={m}
                active={tool.kind === 'floor' && tool.material === m.id}
                onClick={() =>
                  tool.kind === 'floor' && tool.material === m.id
                    ? studio.setTool({ kind: 'select' })
                    : studio.setTool({ kind: 'floor', material: m.id, brush: tool.kind === 'floor' ? tool.brush : lastBrush })
                }
              />
            ))}
            {items.walls?.map((m) => (
              <MaterialTile
                key={m.id}
                m={m}
                active={tool.kind === 'wallpaper' && tool.material === m.id}
                onClick={() =>
                  tool.kind === 'wallpaper' && tool.material === m.id ? studio.setTool({ kind: 'select' }) : studio.setTool({ kind: 'wallpaper', material: m.id })
                }
              />
            ))}
            {items.exteriors?.map((e) => <ExteriorTile key={e.id} exterior={e} active={s.room.environmentSettings.exterior === e.id} onClick={() => studio.setExterior(e.id)} />)}
          </div>
        </div>
      )}
    </div>
  );
}

/** Blueprint tiles: the library first, then favourites, the player's own and the samples. */
function BlueprintTiles({ studio }: { studio: Studio }) {
  const [s] = useStudio();
  const { mine, samples } = useBlueprints();
  const live = [...mine.filter((b) => !b.archived), ...samples];
  const list = [...live.filter((b) => b.favorite), ...live.filter((b) => !b.favorite)];
  const active = s.tool.kind === 'blueprint' ? s.tool.id : undefined;
  const { limit, sentinel, more } = useProgressive(list.length, 'blueprints', 48);
  return (
    <>
      <button type="button" class="tile bp-lib-tile" aria-label="藍圖庫" data-tip="藍圖庫" onClick={() => blueprintLibrary.open()}>
        <Icon path={I.mdiBookshelf} size={30} />
      </button>
      {list.slice(0, limit).map((b) => (
        <button type="button" key={b.id} class={`tile bp-tile ${active === b.id ? 'is-active' : ''}`} aria-label={b.name} data-tip={b.name} onClick={() => studio.startBlueprint(b)}>
          <BlueprintCover bp={b} catalog={studio.catalog} />
          {b.favorite && <span class="tile-kind" aria-hidden="true"><Icon path={I.mdiHeart} size={13} /></span>}
        </button>
      ))}
      {more && <span ref={sentinel} class="list-sentinel" aria-hidden="true" />}
    </>
  );
}

export function rememberBrush(b: FloorBrush) {
  lastBrush = b;
}

function MaterialTile({ m, active, onClick }: { m: FloorMaterial | WallMaterial; active: boolean; onClick: () => void }) {
  return (
    <button type="button" class={`tile mat-tile ${m.kind === 'wallpaper' ? 'is-wall' : ''} ${active ? 'is-active' : ''}`} aria-label={m.name} data-tip={m.name} onClick={onClick}>
      <img src={materialThumb(m)} alt="" draggable={false} />
    </button>
  );
}

function ExteriorTile({ exterior, active, onClick }: { exterior: ExteriorDefinition; active: boolean; onClick: () => void }) {
  return (
    <button type="button" class={`tile exterior-tile ${active ? 'is-active' : ''}`} aria-label={exterior.name} aria-pressed={active} data-tip={exterior.name} onClick={onClick}>
      <img src={exteriorThumb(exterior.id)} alt="" draggable={false} />
      <span class="tile-kind" aria-hidden="true"><Icon path={I.mdiForestOutline} size={15} /></span>
    </button>
  );
}

const DRAG_OUT_PX = 12;

function capture(el: Element, id: number) {
  try {
    el.setPointerCapture(id);
  } catch {
    /* pointer already released (or synthetic): dragging still works while over the tile */
  }
}

/** Memoized: a state change (save status, a drag step) does not re-render every tile. */
const FurnitureTile = memo(function FurnitureTile({ def, studio, inventory, active, fav }: { def: FurnitureDefinition; studio: Studio; inventory: { current: HTMLDivElement | null }; active: boolean; fav: boolean }) {
  const g = useRef<{ id: number; x: number; y: number; dragging: boolean; suppressClick: boolean; before?: string } | null>(null);
  const src = useFurnitureThumb(def);

  const world = (e: PointerEvent) => studio.scene.clientToWorld(e.clientX, e.clientY);
  const outside = (e: PointerEvent) => {
    const r = inventory.current?.getBoundingClientRect();
    return !r || e.clientY < r.top - 4;
  };

  const down = (e: JSX.TargetedPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    if ((e.target as Element).closest('.tile-fav')) return;
    g.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dragging: false, suppressClick: false };
    if (e.pointerType === 'mouse') capture(e.currentTarget, e.pointerId);
  };
  const move = (e: JSX.TargetedPointerEvent<HTMLButtonElement>) => {
    const st = g.current;
    if (!st || st.id !== e.pointerId) return;
    if (!st.dragging) {
      if (Math.hypot(e.clientX - st.x, e.clientY - st.y) < DRAG_OUT_PX) return;
      // only an upward drag takes furniture out (sideways = scroll the rows)
      if (st.y - e.clientY < Math.abs(e.clientX - st.x)) {
        if (e.pointerType !== 'mouse') g.current = null;
        return;
      }
      st.dragging = true;
      st.suppressClick = true;
      st.before = studio.lastPlacedId;
      capture(e.currentTarget, e.pointerId);
      studio.ensurePlacing(def.id);
      studio.pointerDown(world(e), { touch: true });
    }
    const p = world(e);
    studio.trackPointer(p);
    if (outside(e)) studio.pointerMove(p, 99);
  };
  const up = (e: JSX.TargetedPointerEvent<HTMLButtonElement>) => {
    const st = g.current;
    if (!st || st.id !== e.pointerId) return;
    if (st.dragging) {
      if (outside(e)) studio.pointerUp(world(e), { touch: true });
      else studio.abortGesture();
      const placed = studio.lastPlacedId !== st.before ? studio.lastPlacedId : undefined;
      studio.setTool({ kind: 'select' });
      if (placed) studio.select(placed);
      setTimeout(() => (g.current = null), 0);
      return;
    }
    g.current = null;
  };
  const cancel = () => {
    if (g.current?.dragging) {
      studio.abortGesture();
      studio.setTool({ kind: 'select' });
    }
    g.current = null;
  };

  return (
    <button
      type="button"
      class={`tile ${active ? 'is-active' : ''}`}
      aria-label={def.name}
      data-tip={def.name}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
      onClick={(e) => {
        if ((e.target as Element).closest('.tile-fav')) return;
        if (g.current?.suppressClick) return;
        studio.startPlacing(def.id);
      }}
    >
      {src ? <img src={src} alt="" draggable={false} /> : <Icon path={I.mdiImageOutline} size={28} />}
      <span
        role="button"
        tabIndex={-1}
        class={`tile-fav ${fav ? 'is-on' : ''}`}
        aria-label={fav ? '取消最愛' : '加入最愛'}
        onClick={(e) => { e.stopPropagation(); studio.toggleFavorite(def.id); }}
      >
        <Icon path={fav ? I.mdiHeart : I.mdiHeartOutline} size={14} />
      </span>
    </button>
  );
});
