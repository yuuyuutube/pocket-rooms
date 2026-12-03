/**
 * One room's page in the MY WORLD album: cover, category, tags, details, snapshots and the
 * management actions. Entering the room stays a single tap on the card; everything here is
 * the "advanced" side.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { useStudio } from '../hooks';
import { Icon, IconButton, TextButton } from '../components/controls';
import { dialogs, toast } from '../components/overlays';
import * as I from '../icons';
import { roomsRepo, type RoomMeta, type SnapshotMeta } from '../../data/repo';
import type { RoomCategory } from '../../data/roomCategories';
import { downloadBlob, safeFileName } from '../../render/photo';
import { MAX_SNAPSHOTS } from '../../studio/studio';
import { SizeGlyph, categoryIcon, formatDate, originText } from './common';

export function RoomSheet({ meta, thumb, categories, onClose, onEnter, onRetakeCover }: {
  meta: RoomMeta; thumb?: string; categories: RoomCategory[];
  onClose: () => void; onEnter: () => void; onRetakeCover: () => void;
}) {
  const [s, studio] = useStudio();
  const [snaps, setSnaps] = useState<SnapshotMeta[]>([]);
  const [tag, setTag] = useState('');
  const [busy, setBusy] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const current = meta.id === s.room.id;

  const loadSnaps = async () => setSnaps(await roomsRepo.snapshots(meta.id));
  useEffect(() => { void loadSnaps(); }, [meta.id, meta.snapshots]);
  useEffect(() => { sheetRef.current?.focus({ preventScroll: true }); }, []);

  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  };

  const rename = () => run(async () => {
    const name = await dialogs.prompt({ value: meta.name, ok: '好' });
    if (name) await studio.renameRoom(meta.id, name);
  });
  const setCategory = (id?: string) => run(() => studio.updateRoomMeta(meta.id, { categoryId: id }));
  const addTag = () => {
    const t = tag.trim().slice(0, 20);
    setTag('');
    if (!t || meta.tags.includes(t)) return;
    if (meta.tags.length >= 12) return toast('最多 12 個標籤');
    void run(() => studio.updateRoomMeta(meta.id, { tags: [...meta.tags, t] }));
  };
  const removeTag = (t: string) => run(() => studio.updateRoomMeta(meta.id, { tags: meta.tags.filter((x) => x !== t) }));
  const duplicate = () => run(async () => {
    const name = await dialogs.prompt({ value: `${meta.name} 2`, ok: '複製' });
    if (!name) return;
    const copy = await studio.duplicateRoom(meta.id, name);
    if (copy) toast(`已複製為「${copy.name}」`);
  });
  const exportJson = () => run(async () => {
    if (current) await studio.saveNow();
    const room = await roomsRepo.get(meta.id);
    if (!room) return;
    const blob = new Blob([JSON.stringify({ kind: 'pocket-rooms/room', schemaVersion: room.schemaVersion, room }, null, 1)], { type: 'application/json' });
    downloadBlob(blob, `${safeFileName(room.name)}.json`);
  });
  const archive = () => run(() => studio.updateRoomMeta(meta.id, { archived: !meta.archived }));
  const remove = () => run(async () => {
    const extra = meta.snapshots ? `，連同 ${meta.snapshots} 個快照` : '';
    const ok = await dialogs.confirm({ message: `刪除「${meta.name}」${extra}？刪除後無法復原。`, ok: '刪除', danger: true });
    if (!ok) return;
    await studio.deleteRoom(meta.id);
    onClose();
  });

  const snapshot = () => run(async () => {
    const label = await dialogs.prompt({ value: formatDate(Date.now(), true), ok: '建立快照' });
    if (!label) return;
    if (await studio.createSnapshot(meta.id, label)) { toast('已建立快照'); await loadSnaps(); }
  });
  const restore = (sn: SnapshotMeta) => run(async () => {
    const ok = await dialogs.confirm({ message: `把「${meta.name}」還原成這個快照？目前的布置會先自動存成快照。`, ok: '還原' });
    if (!ok) return;
    if (await studio.restoreSnapshot(sn.id)) { toast('已還原'); await loadSnaps(); }
  });
  const snapToRoom = (sn: SnapshotMeta) => run(async () => {
    const name = await dialogs.prompt({ value: `${meta.name}・${sn.label ?? formatDate(sn.at)}`, ok: '建立房間' });
    if (!name) return;
    const room = await studio.duplicateRoom(sn.id, name);
    if (room) toast(`已建立「${room.name}」`);
  });
  const renameSnap = (sn: SnapshotMeta) => run(async () => {
    const label = await dialogs.prompt({ value: sn.label ?? '', ok: '好' });
    if (label === null) return;
    await studio.renameSnapshot(sn.id, label);
    await loadSnaps();
  });
  const deleteSnap = (sn: SnapshotMeta) => run(async () => {
    const ok = await dialogs.confirm({ message: `刪除快照「${sn.label ?? formatDate(sn.at, true)}」？`, ok: '刪除', danger: true });
    if (!ok) return;
    await studio.deleteSnapshot(sn.id);
    await loadSnaps();
  });

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !dialogs.isOpen()) { e.stopPropagation(); onClose(); }
  };
  const category = categories.find((c) => c.id === meta.categoryId);

  return (
    <div class="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={onKey}>
      <div class="sheet room-sheet" role="dialog" aria-modal="true" aria-label={meta.name} tabIndex={-1} ref={sheetRef}>
        <div class="sheet-head">
          <h2 class="sheet-title">{meta.name}</h2>
          <IconButton icon={I.mdiPencilOutline} label="重新命名" size="sm" tone="ghost" onClick={() => void rename()} />
          <div class="grow" />
          <IconButton icon={I.mdiClose} label="關閉" tone="ghost" onClick={onClose} />
        </div>
        <div class="sheet-body">
          <div class="sheet-cover">
            {thumb ? <img src={thumb} alt="" draggable={false} /> : <SizeGlyph w={meta.size.w} d={meta.size.d} size={60} />}
            <div class="sheet-cover-tools">
              <IconButton icon={I.mdiCameraRetakeOutline} label="重新拍攝封面" size="sm" onClick={onRetakeCover} />
              {meta.thumbnail && <IconButton icon={I.mdiImageAutoAdjust} label="改用自動封面" size="sm" onClick={() => void run(() => studio.clearCover(meta.id))} />}
            </div>
          </div>

          <div class="sheet-actions">
            <TextButton tone="accent" onClick={onEnter} disabled={busy}><Icon path={I.mdiHomeImportOutline} size={18} />進入房間</TextButton>
            <IconButton icon={meta.favorite ? I.mdiHeart : I.mdiHeartOutline} label={meta.favorite ? '取消最愛' : '設為最愛'} active={meta.favorite}
              onClick={() => void run(() => studio.updateRoomMeta(meta.id, { favorite: !meta.favorite }))} />
            <IconButton icon={I.mdiContentCopy} label="複製房間" onClick={() => void duplicate()} />
            <IconButton icon={I.mdiFileExportOutline} label="匯出 JSON" onClick={() => void exportJson()} />
            <IconButton icon={meta.archived ? I.mdiArchiveRemoveOutline : I.mdiArchiveOutline} label={meta.archived ? '取消封存' : '封存'} onClick={() => void archive()} />
            <IconButton icon={I.mdiDeleteOutline} label="刪除" tone="danger" onClick={() => void remove()} />
          </div>

          <section class="sheet-sec" aria-label="分類">
            <div class="chip-row">
              <button type="button" class={`chip ${!category ? 'is-on' : ''}`} onClick={() => void setCategory(undefined)}>未分類</button>
              {categories.map((c) => (
                <button type="button" key={c.id} class={`chip ${c.id === meta.categoryId ? 'is-on' : ''}`} onClick={() => void setCategory(c.id)}>
                  <Icon path={categoryIcon(c)} size={16} />{c.name}
                </button>
              ))}
            </div>
          </section>

          <section class="sheet-sec" aria-label="標籤">
            <div class="chip-row">
              {meta.tags.map((t) => (
                <span class="chip is-tag" key={t}>
                  <Icon path={I.mdiTagOutline} size={14} />{t}
                  <button type="button" class="chip-x" aria-label={`移除標籤 ${t}`} onClick={() => void removeTag(t)}><Icon path={I.mdiClose} size={14} /></button>
                </span>
              ))}
              <form class="tag-add" onSubmit={(e) => { e.preventDefault(); addTag(); }}>
                <Icon path={I.mdiTagOutline} size={16} />
                <input class="tag-input" value={tag} maxLength={20} placeholder="新增標籤" aria-label="新增標籤"
                  onInput={(e) => setTag((e.target as HTMLInputElement).value)} onBlur={addTag} />
              </form>
            </div>
          </section>

          <dl class="sheet-info">
            <div data-tip="尺寸"><dt><Icon path={I.isoWidth} size={18} /></dt><dd>{meta.size.w} × {meta.size.d}</dd></div>
            <div data-tip="家具數量"><dt><Icon path={I.mdiSofaOutline} size={18} /></dt><dd>{meta.count}</dd></div>
            <div data-tip="建立日期"><dt><Icon path={I.mdiCalendarOutline} size={18} /></dt><dd>{formatDate(meta.createdAt)}</dd></div>
            <div data-tip="最後修改"><dt><Icon path={I.mdiClockOutline} size={18} /></dt><dd>{formatDate(meta.updatedAt, true)}</dd></div>
            {meta.origin && <div class="is-wide" data-tip="來源"><dt><Icon path={I.mdiSourceBranch} size={18} /></dt><dd>{originText(meta.origin)}</dd></div>}
          </dl>

          <section class="sheet-sec" aria-label="快照">
            <div class="sec-head">
              <Icon path={I.mdiBackupRestore} size={20} />
              <span class="sec-count">{snaps.length} / {MAX_SNAPSHOTS}</span>
              <div class="grow" />
              <TextButton onClick={() => void snapshot()} disabled={busy}><Icon path={I.mdiCameraPlusOutline} size={18} />建立快照</TextButton>
            </div>
            {snaps.length > 0 && (
              <ul class="snap-list">
                {snaps.map((sn) => (
                  <li key={sn.id} class="snap-item">
                    <div class="snap-main">
                      <span class="snap-label">{sn.label ?? formatDate(sn.at, true)}</span>
                      <span class="snap-meta">{sn.label ? `${formatDate(sn.at, true)}・` : ''}{sn.size.w}×{sn.size.d}・{sn.count} 件</span>
                    </div>
                    <IconButton icon={I.mdiRestore} label="還原成這個快照" size="sm" onClick={() => void restore(sn)} />
                    <IconButton icon={I.mdiContentCopy} label="另存為新房間" size="sm" onClick={() => void snapToRoom(sn)} />
                    <IconButton icon={I.mdiPencilOutline} label="重新命名快照" size="sm" onClick={() => void renameSnap(sn)} />
                    <IconButton icon={I.mdiDeleteOutline} label="刪除快照" size="sm" tone="danger" onClick={() => void deleteSnap(sn)} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
