/**
 * WORLD BACKUP entry of the room list: export the whole world, or restore one after a preview.
 * A restore validates everything first, offers to export the current world, then replaces it
 * in one transaction and reloads (see src/data/backup.ts).
 */
import { useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { useDismiss, useStudio } from './hooks';
import { Icon, IconButton, TextButton } from './components/controls';
import { dialogs, toast } from './components/overlays';
import * as I from './icons';
import {
  countWorld, exportWorld, parseBackup, readWorld, restoreReplace, type BackupCounts, type BackupPreview, type KnownContent,
} from '../data/backup';
import { kvGet } from '../data/db';
import { downloadBlob } from '../render/photo';
import { FLOORS, WALLPAPERS } from '../art/materials';
import { exteriorById } from '../content/exteriors';
import type { FurnitureCatalog } from '../data/catalog';

const MAX_BACKUP_BYTES = 1024 * 1024 * 1024;

export function knownContent(catalog: FurnitureCatalog): KnownContent {
  return {
    furniture: (id) => catalog.isBuiltIn(id),
    material: (id) => FLOORS.some((m) => m.id === id) || WALLPAPERS.some((m) => m.id === id),
    exterior: (id) => !!exteriorById(id),
  };
}

export const formatBytes = (n: number) =>
  n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

const ROWS: Array<{ key: keyof BackupCounts; icon: string; label: string }> = [
  { key: 'rooms', icon: I.mdiHomeOutline, label: '房間' },
  { key: 'snapshots', icon: I.mdiBackupRestore, label: '房間快照' },
  { key: 'furniture', icon: I.mdiSofaOutline, label: '自製家具' },
  { key: 'materials', icon: I.mdiTextureBox, label: '自製地板與壁紙' },
  { key: 'collections', icon: I.mdiShapeOutline, label: '系列' },
  { key: 'drafts', icon: I.mdiPencilRuler, label: '工坊草稿' },
  { key: 'blueprints', icon: I.mdiLayersTripleOutline, label: '藍圖' },
  { key: 'photos', icon: I.mdiImageAlbum, label: '照片' },
  { key: 'assets', icon: I.mdiImageMultipleOutline, label: '圖片' },
  { key: 'kv', icon: I.mdiCogOutline, label: '偏好設定' },
];

export function BackupButton() {
  const [, studio] = useStudio();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ p: BackupPreview; current: BackupCounts; currentRooms: Array<{ id: string; name: string }>; stale: boolean } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useDismiss(open, ref, () => setOpen(false));

  const doExport = async () => {
    setOpen(false);
    setBusy(true);
    try {
      await studio.saveNow();
      const { blob, name } = await exportWorld('full');
      downloadBlob(blob, name);
      toast(`已匯出世界備份（${formatBytes(blob.size)}）`);
      return true;
    } catch (e) {
      console.error(e);
      toast('匯出失敗');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const pick = async (file: File) => {
    setBusy(true);
    try {
      if (file.size > MAX_BACKUP_BYTES) { await dialogs.alert('檔案太大，無法讀取'); return; }
      const p = await parseBackup(new Uint8Array(await file.arrayBuffer()), knownContent(studio.catalog));
      await studio.saveNow();
      const now = await readWorld();
      const last = await kvGet<number>('lastBackupAt', 0);
      const newest = Math.max(0, ...now.records.rooms.map((r) => Number(r.updatedAt) || 0));
      const currentRooms = now.records.rooms.filter((r) => !r.snapshot).map((r) => ({ id: String(r.id), name: String(r.name) }));
      setPreview({ p, current: countWorld(now), currentRooms, stale: newest > last });
    } catch (e) {
      console.error(e);
      await dialogs.alert('無法讀取這個檔案');
    } finally {
      setBusy(false);
    }
  };

  const replace = async () => {
    if (!preview?.p.world) return;
    const { p, current, stale } = preview;
    const choice = await dialogs.choose({
      message: `以備份取代目前的世界？目前的 ${current.rooms} 個房間與所有自製內容都會被取代，無法復原。`,
      options: [
        { id: 'export', text: '先匯出目前世界，再取代', tone: stale ? 'accent' : 'default' },
        { id: 'replace', text: '直接取代', tone: 'danger' },
      ],
    });
    if (!choice) return;
    if (choice === 'export' && !(await doExport())) return;
    setBusy(true);
    studio.freeze();
    try {
      await restoreReplace(p.world!);
      location.reload();
    } catch (e) {
      studio.freeze(false);
      setBusy(false);
      await dialogs.alert((e as Error).message || '還原失敗，目前的世界沒有變更');
    }
  };

  return (
    <div class="pop-anchor" ref={ref}>
      <IconButton icon={I.mdiArchiveOutline} label="世界備份" active={open} disabled={busy} onClick={() => setOpen(!open)} />
      {open && (
        <div class="popover pop-right card-pop backup-pop">
          <IconButton icon={I.mdiArchiveArrowDownOutline} label="匯出世界備份" onClick={() => void doExport()} />
          <IconButton icon={I.mdiArchiveArrowUpOutline} label="從備份還原" onClick={() => { setOpen(false); fileRef.current?.click(); }} />
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept=".zip,application/zip"
        hidden
        onChange={(e) => {
          const f = (e.target as HTMLInputElement).files?.[0];
          (e.target as HTMLInputElement).value = '';
          if (f) void pick(f);
        }}
      />
      {preview && (
        <RestorePreview
          {...preview}
          busy={busy}
          onCancel={() => setPreview(null)}
          onExport={() => void doExport().then((ok) => ok && setPreview({ ...preview, stale: false }))}
          onReplace={() => void replace()}
        />
      )}
    </div>
  );
}

function RestorePreview({ p, current, currentRooms, stale, busy, onCancel, onExport, onReplace }: {
  p: BackupPreview; current: BackupCounts; currentRooms: Array<{ id: string; name: string }>; stale: boolean; busy: boolean;
  onCancel: () => void; onExport: () => void; onReplace: () => void;
}) {
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } };
  const when = p.manifest?.createdAt ? new Date(p.manifest.createdAt) : undefined;
  const errors = p.problems.filter((x) => x.level === 'error');
  // rooms after the restore: kept (same id), new, and current rooms that would disappear
  const backupRooms = (p.world?.records.rooms ?? []).filter((r) => !r.snapshot);
  const backupIds = new Set(backupRooms.map((r) => String(r.id)));
  const currentIds = new Set(currentRooms.map((r) => r.id));
  const rooms = [
    ...backupRooms.map((r) => ({ id: String(r.id), name: String(r.name), state: currentIds.has(String(r.id)) ? 'keep' : 'new' })),
    ...currentRooms.filter((r) => !backupIds.has(r.id)).map((r) => ({ ...r, state: 'gone' })),
  ];
  const warns = p.problems.filter((x) => x.level === 'warn');
  const stop = (e: JSX.TargetedPointerEvent<HTMLDivElement>) => { if (e.target === e.currentTarget && !busy) onCancel(); };
  return (
    <div class="modal-back" onPointerDown={stop} onKeyDown={onKey}>
      <div class="dialog restore-dialog" role="dialog" aria-modal="true" aria-label="從備份還原">
        {p.fatal ? (
          <>
            <p class="dialog-msg restore-fatal"><Icon path={I.mdiAlertCircleOutline} size={22} />{p.fatal}</p>
            <div class="dialog-actions"><TextButton tone="accent" onClick={onCancel}>好</TextButton></div>
          </>
        ) : (
          <>
            <div class="restore-meta">
              <Icon path={I.mdiArchiveOutline} size={22} />
              <span>{when ? when.toLocaleString() : ''}</span>
              <span class="restore-size">{formatBytes(p.bytes)}</span>
            </div>
            <table class="restore-table">
              <tbody>
                {ROWS.map((r) => (
                  <tr key={r.key} class={current[r.key] === p.counts[r.key] ? '' : 'is-diff'} data-tip={r.label} aria-label={`${r.label}：目前 ${current[r.key]}，備份 ${p.counts[r.key]}`}>
                    <td><Icon path={r.icon} size={20} /></td>
                    <td class="num">{current[r.key]}</td>
                    <td><Icon path={I.mdiArrowRight} size={16} /></td>
                    <td class="num">{p.counts[r.key]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {(errors.length > 0 || warns.length > 0) && (
              <ul class="restore-problems">
                {[...errors, ...warns].map((x) => (
                  <li class={`is-${x.level}`}>
                    <Icon path={x.level === 'error' ? I.mdiAlertCircleOutline : I.mdiAlertOutline} size={16} />
                    <span><b>{x.where}</b> {x.message}</span>
                  </li>
                ))}
              </ul>
            )}
            <div class="restore-rooms">
              {rooms.map((r) => (
                <span key={r.id} class={`restore-room is-${r.state}`} data-tip={r.state === 'gone' ? '還原後會消失' : r.state === 'new' ? '目前沒有' : undefined}>{r.name}</span>
              ))}
            </div>
            <div class="restore-actions">
              <TextButton tone={stale ? 'accent' : 'default'} disabled={busy} onClick={onExport}>
                <Icon path={I.mdiArchiveArrowDownOutline} size={18} />先匯出目前世界
              </TextButton>
              <div class="restore-actions-end">
                <TextButton disabled={busy} onClick={onCancel}>取消</TextButton>
                <TextButton tone="danger" disabled={busy} onClick={onReplace}>取代目前世界</TextButton>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
