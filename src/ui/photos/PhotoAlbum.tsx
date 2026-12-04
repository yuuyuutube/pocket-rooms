/**
 * PHOTO ALBUM (STAGE 4.5): saved photos with their storage use, search by name / tag, sort by
 * date or size, bulk delete, and a detail sheet (rename, tags, download, use as a room /
 * series / blueprint cover, delete). Covers are separate small copies, so deleting a photo
 * never breaks a cover.
 */
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useStudio } from '../hooks';
import { Icon, IconButton, Segmented, TextButton } from '../components/controls';
import { dialogs, toast } from '../components/overlays';
import { TagEditor } from '../blueprints/fields';
import { formatDate } from '../world/common';
import { formatBytes } from '../WorldBackup';
import { photosRepo, onPhotosChanged } from '../../data/photos';
import { assetUrl, getAsset, putAsset, release } from '../../data/assets';
import { roomsRepo } from '../../data/repo';
import { blueprintsRepo } from '../../data/blueprints';
import { isSampleBlueprint } from '../../content/blueprints';
import { downloadBlob, safeFileName } from '../../render/photo';
import { PHOTO_RATIOS } from '../../render/photoLayout';
import { PHOTO_LIMITS, type PhotoRecord } from '../../model/photo';
import { shrinkBlob } from './shot';
import { STYLE_META } from './meta';
import * as I from '../icons';

const COVER_EDGE = 1200;
type Sort = 'date' | 'size';

function useAssetUrl(id: string | undefined, releaseOnDone = false) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!id) return;
    let live = true;
    void assetUrl(id).then((u) => live && setUrl(u));
    return () => { live = false; if (releaseOnDone) release(id); };
  }, [id]);
  return url;
}

export function PhotoAlbum({ onClose, onCoverChanged }: { onClose: () => void; onCoverChanged: () => void }) {
  const [photos, setPhotos] = useState<PhotoRecord[] | null>(null);
  const [sort, setSort] = useState<Sort>('date');
  const [query, setQuery] = useState<string | null>(null);
  const [picking, setPicking] = useState<Set<string> | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    const load = () => void photosRepo.list().then(setPhotos);
    load();
    return onPhotosChanged(load);
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || dialogs.isOpen() || open) return;
      e.stopPropagation();
      if (picking) setPicking(null);
      else onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [open, picking]);

  const shown = useMemo(() => {
    let list = photos ?? [];
    const q = query?.trim().toLowerCase();
    if (q) list = list.filter((p) => `${p.name} ${p.tags.join(' ')} ${p.room?.name ?? ''}`.toLowerCase().includes(q));
    return sort === 'size' ? [...list].sort((a, b) => b.bytes - a.bytes) : list;
  }, [photos, sort, query]);
  const bytes = (photos ?? []).reduce((s, p) => s + p.bytes, 0);
  const current = open ? photos?.find((p) => p.id === open) : undefined;

  const removeMany = async (ids: string[]) => {
    const n = ids.length;
    if (!n) return;
    const ok = await dialogs.confirm({ message: n === 1 ? '刪除這張照片？' : `刪除 ${n} 張照片？`, ok: '刪除', danger: true });
    if (!ok) return;
    await photosRepo.delete(ids);
    setPicking(null);
    setOpen(null);
    toast(n === 1 ? '已刪除照片' : `已刪除 ${n} 張照片`);
  };

  const tap = (p: PhotoRecord) => {
    if (!picking) { setOpen(p.id); return; }
    const next = new Set(picking);
    if (next.has(p.id)) next.delete(p.id);
    else next.add(p.id);
    setPicking(next);
  };

  return (
    <div class="world photo-album" role="dialog" aria-modal="true" aria-label="相簿" onPointerDown={(e) => e.stopPropagation()}>
      <div class="world-head">
        <IconButton icon={I.mdiArrowLeft} label="返回" onClick={onClose} />
        <Icon path={I.mdiImageAlbum} size={24} />
        <span class="album-usage" data-tip="照片佔用空間">
          <Icon path={I.mdiHarddisk} size={18} />
          {photos?.length ?? 0} · {formatBytes(bytes)}
        </span>
        <div class="grow" />
        <Segmented<Sort>
          label="排序"
          value={sort}
          onChange={setSort}
          options={[
            { value: 'date', icon: I.mdiSortClockDescendingOutline, label: '最新' },
            { value: 'size', icon: I.mdiSortNumericDescending, label: '檔案最大' },
          ]}
        />
        <IconButton icon={I.mdiMagnify} label="搜尋照片" active={query !== null} onClick={() => setQuery(query === null ? '' : null)} />
        <IconButton icon={I.mdiCheckboxMultipleMarkedOutline} label="選取多張" active={!!picking} disabled={!photos?.length} onClick={() => setPicking(picking ? null : new Set())} />
      </div>

      {(query !== null || picking) && (
        <div class="world-filters">
          {picking ? (
            <div class="album-pickbar">
              <IconButton icon={I.mdiClose} label="取消選取" tone="ghost" onClick={() => setPicking(null)} />
              <span class="album-count">{picking.size}</span>
              <IconButton icon={I.mdiSelectAll} label="全選" onClick={() => setPicking(new Set(shown.map((p) => p.id)))} />
              <div class="grow" />
              <TextButton tone="danger" disabled={!picking.size} onClick={() => void removeMany([...picking])}><Icon path={I.mdiDeleteOutline} size={18} />刪除</TextButton>
            </div>
          ) : (
            <div class="search-box">
              <Icon path={I.mdiMagnify} size={20} />
              <input class="text-input" autoFocus value={query ?? ''} placeholder="名稱、標籤或房間" aria-label="搜尋照片" onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
              <IconButton icon={I.mdiClose} label="清除搜尋" size="sm" tone="ghost" onClick={() => setQuery(null)} />
            </div>
          )}
        </div>
      )}

      <div class="world-grid album-grid">
        {shown.map((p) => <PhotoCard key={p.id} p={p} picked={picking?.has(p.id)} onTap={() => tap(p)} />)}
        {photos && !shown.length && (
          <div class="world-empty" aria-label="沒有照片">
            <Icon path={I.mdiImageAlbum} size={48} />
          </div>
        )}
      </div>

      {current && <PhotoSheet p={current} onClose={() => setOpen(null)} onDelete={() => void removeMany([current.id])} onCoverChanged={onCoverChanged} />}
    </div>
  );
}

function PhotoCard({ p, picked, onTap }: { p: PhotoRecord; picked?: boolean; onTap: () => void }) {
  const url = useAssetUrl(p.thumb);
  return (
    <div class={`room-card album-card ${picked ? 'is-current' : ''}`}>
      <button type="button" class="room-card-main" onClick={onTap} aria-label={p.name} aria-pressed={picked}>
        <div class={`room-thumb ${p.settings.background === null || p.settings.style === 'transparent' ? 'is-clear' : ''}`}>{url && <img src={url} alt="" draggable={false} />}</div>
        <div class="room-card-name">{p.name}</div>
        <div class="room-card-meta">
          <span>{formatDate(p.createdAt)}</span>
          <span>{formatBytes(p.bytes)}</span>
        </div>
      </button>
      {picked !== undefined && (
        <span class={`album-check ${picked ? 'is-on' : ''}`} aria-hidden="true"><Icon path={picked ? I.mdiCheckboxMarked : I.mdiCheckboxBlankOutline} size={22} /></span>
      )}
    </div>
  );
}

type Target = 'room' | 'series' | 'blueprint';

function PhotoSheet({ p, onClose, onDelete, onCoverChanged }: { p: PhotoRecord; onClose: () => void; onDelete: () => void; onCoverChanged: () => void }) {
  const [s, studio] = useStudio();
  const catalog = studio.catalog;
  const url = useAssetUrl(p.image, true);
  const [target, setTarget] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(p.name);
  useEffect(() => setName(p.name), [p.id]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || dialogs.isOpen()) return;
      e.stopPropagation();
      if (target) setTarget(null);
      else onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [target]);

  const rename = () => {
    const n = name.trim();
    if (n && n !== p.name) void photosRepo.patch(p.id, { name: n });
    else setName(p.name);
  };
  const download = async () => {
    const blob = await getAsset(p.image);
    if (blob) downloadBlob(blob, `${safeFileName(p.name)}.${p.type === 'image/webp' ? 'webp' : 'png'}`);
  };

  /** A small copy of the photo as its own asset: covers keep working after the photo is deleted. */
  const coverCopy = async () => {
    const blob = await getAsset(p.image);
    if (!blob) throw new Error('照片圖片遺失');
    return putAsset(await shrinkBlob(blob, COVER_EDGE));
  };
  const setCover = async (kind: Target, id: string, label: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const asset = await coverCopy();
      if (kind === 'room') {
        if (id === s.room.id && !s.sandbox) await studio.setCover(asset);
        else {
          const room = await roomsRepo.get(id);
          if (!room) throw new Error('房間不存在');
          await roomsRepo.put({ ...room, thumbnail: asset });
          await studio.refreshRooms();
        }
        onCoverChanged();
      } else if (kind === 'series') {
        const c = catalog.collection(id);
        if (!c) throw new Error('系列不存在');
        await catalog.saveCollection({ ...c, cover: asset });
      } else {
        await blueprintsRepo.patch(id, { cover: asset });
      }
      setTarget(null);
      toast(`已設為「${label}」的封面`);
    } catch (e) {
      console.error(e);
      toast((e as Error).message || '設定封面失敗');
    } finally {
      setBusy(false);
    }
  };

  const ratio = PHOTO_RATIOS.find((r) => r.id === p.settings.ratio);
  const clear = p.settings.background === null || p.settings.style === 'transparent';

  return (
    <div class="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div class="sheet photo-sheet" role="dialog" aria-label={p.name}>
        <div class="sheet-head">
          <input class="text-input sheet-name" aria-label="照片名稱" maxLength={PHOTO_LIMITS.name} value={name}
            onInput={(e) => setName((e.target as HTMLInputElement).value)} onBlur={rename} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
          <IconButton icon={I.mdiClose} label="關閉" tone="ghost" onClick={onClose} />
        </div>
        <div class="sheet-body">
          <div class={`photo-preview ${clear ? 'is-clear' : ''}`}>{url && <img src={url} alt="" draggable={false} />}</div>
          <div class="sheet-actions">
            <TextButton tone="accent" onClick={() => void download()}><Icon path={I.mdiDownload} size={18} />下載</TextButton>
            <IconButton icon={I.mdiDeleteOutline} label="刪除照片" tone="ghost" onClick={onDelete} />
          </div>

          <div class="sheet-sec">
            <div class="cover-targets" role="group" aria-label="設為封面">
              <Icon path={I.mdiImageCheckOutline} size={20} />
              <TargetBtn on={target === 'room'} icon={I.mdiHomeOutline} label="設為房間封面" onClick={() => setTarget(target === 'room' ? null : 'room')} />
              <TargetBtn on={target === 'series'} icon={I.mdiBookshelf} label="設為系列封面" onClick={() => setTarget(target === 'series' ? null : 'series')} />
              <TargetBtn on={target === 'blueprint'} icon={I.mdiLayersTripleOutline} label="設為藍圖封面" onClick={() => setTarget(target === 'blueprint' ? null : 'blueprint')} />
            </div>
            {target && <TargetList kind={target} p={p} busy={busy} onPick={(id, label) => void setCover(target, id, label)} />}
          </div>

          <div class="sheet-sec">
            <TagEditor tags={p.tags} onChange={(tags) => void photosRepo.patch(p.id, { tags })} />
          </div>

          <dl class="sheet-info">
            {p.room && <div class="is-wide"><dt data-tip="拍攝的房間"><Icon path={I.mdiHomeOutline} size={18} /></dt><dd>{p.room.name}</dd></div>}
            <div><dt data-tip="拍攝時間"><Icon path={I.mdiCalendarOutline} size={18} /></dt><dd>{formatDate(p.createdAt, true)}</dd></div>
            <div><dt data-tip="尺寸"><Icon path={I.mdiImageSizeSelectLarge} size={18} /></dt><dd>{p.width} × {p.height}</dd></div>
            <div><dt data-tip="檔案大小"><Icon path={I.mdiHarddisk} size={18} /></dt><dd>{formatBytes(p.bytes)}{p.type === 'image/webp' ? ' · WebP' : ' · PNG'}</dd></div>
            <div><dt data-tip="樣式"><Icon path={STYLE_META[p.settings.style].icon} size={18} /></dt><dd>{STYLE_META[p.settings.style].label}{ratio && ratio.id !== 'auto' ? ` · ${ratio.name}` : ''}</dd></div>
          </dl>
        </div>
      </div>
    </div>
  );
}

function TargetBtn({ on, icon, label, onClick }: { on: boolean; icon: string; label: string; onClick: () => void }) {
  return (
    <button type="button" class={`cover-target ${on ? 'is-on' : ''}`} aria-pressed={on} aria-label={label} data-tip={label} onClick={onClick}>
      <Icon path={icon} size={20} />
    </button>
  );
}

/** Rooms (the photo's own room first), live series or own blueprints to use the photo as cover. */
function TargetList({ kind, p, busy, onPick }: { kind: Target; p: PhotoRecord; busy: boolean; onPick: (id: string, label: string) => void }) {
  const [s, studio] = useStudio();
  const catalog = studio.catalog;
  const [items, setItems] = useState<Array<{ id: string; name: string }> | null>(null);
  useEffect(() => {
    let live = true;
    setItems(null);
    void (async () => {
      let list: Array<{ id: string; name: string }>;
      if (kind === 'room') {
        list = s.rooms.map((r) => ({ id: r.id, name: r.name }));
        const own = p.room && list.findIndex((r) => r.id === p.room!.id);
        if (own && own > 0) list = [list[own], ...list.slice(0, own), ...list.slice(own + 1)];
      } else if (kind === 'series') {
        list = catalog.liveCollections().map((c) => ({ id: c.id, name: c.name }));
      } else {
        list = (await blueprintsRepo.list()).filter((b) => !b.archived && !isSampleBlueprint(b.id)).map((b) => ({ id: b.id, name: b.version > 1 ? `${b.name} v${b.version}` : b.name }));
      }
      if (live) setItems(list);
    })();
    return () => { live = false; };
  }, [kind]);
  if (!items) return null;
  if (!items.length) return <div class="world-empty is-small" aria-label="沒有可以設定的項目"><Icon path={I.mdiMinusCircleOutline} size={28} /></div>;
  return (
    <div class="cover-list" role="listbox">
      {items.map((it) => (
        <button type="button" role="option" class="menu-row" disabled={busy} onClick={() => onPick(it.id, it.name)}>
          {kind === 'room' && it.id === p.room?.id && <Icon path={I.mdiCameraOutline} size={18} />}
          <span class="sel-name">{it.name}</span>
        </button>
      ))}
    </div>
  );
}
