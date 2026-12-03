/**
 * Lab import / export UI (STAGE 3.5): pick files, a folder or a ZIP (or drop them on the
 * lab), read the report, choose what to import. Export writes one item as a ZIP that
 * imports back to the same furniture.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Studio } from '../studio/studio';
import { Icon, IconButton, Toggle } from '../ui/components/controls';
import { dialogs, toast } from '../ui/components/overlays';
import { useDismiss } from '../ui/hooks';
import { downloadBlob, safeFileName } from '../render/photo';
import * as I from '@mdi/js';
import { readPack, summary, formatReport, type ImportReport, type PackFile } from './packIO';
import { commitImport, exportItems, packFilesFrom } from './packStore';
import { formatIssue } from '../model/furnitureSchema';
import type { Work } from './labStore';
import { floorList, wallList } from '../art/materials';

/** Lets the lab route dropped JSON / ZIP files into the import flow. */
let importHandler: ((files: File[]) => void) | null = null;
export const startImport = (files: File[]) => importHandler?.(files);
export const isPackFile = (f: File) => /\.(json|zip)$/i.test(f.name) || f.type === 'application/json' || f.type === 'application/zip';

function pick(opts: { folder?: boolean }, cb: (files: File[]) => void) {
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  if (opts.folder) (input as HTMLInputElement & { webkitdirectory: boolean }).webkitdirectory = true;
  else input.accept = '.json,.zip,application/json,application/zip,image/png,image/webp,image/jpeg';
  input.onchange = () => cb([...(input.files ?? [])]);
  input.click();
}

export function ImportButton({ studio, onDone }: { studio: Studio; onDone: (w?: Work) => void }) {
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [reading, setReading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLDivElement>(null);
  useDismiss(open, ref, () => setOpen(false), btn);
  const catalog = studio.catalog;

  const read = async (files: File[]) => {
    setOpen(false);
    if (!files.length) return;
    setReading(true);
    try {
      const packFiles: PackFile[] = await packFilesFrom(files);
      const builtInMaterials = new Set([...floorList(), ...wallList()].filter((m) => !('custom' in m)).map((m) => m.id));
      setReport(await readPack(packFiles, {
        builtIn: (id) => catalog.isBuiltIn(id),
        custom: (id) => !!catalog.get(id) && !catalog.isBuiltIn(id),
        material: (id) => !!catalog.material(id) || builtInMaterials.has(id),
      }));
    } catch (e) {
      console.error(e);
      void dialogs.alert('讀取檔案失敗');
    } finally {
      setReading(false);
    }
  };
  useEffect(() => {
    importHandler = (files) => void read(files);
    return () => { importHandler = null; };
  }, []);

  return (
    <div class="pop-anchor" ref={btn}>
      <IconButton icon={reading ? I.mdiLoading : I.mdiTrayArrowDown} label="匯入家具檔" onClick={() => setOpen(!open)} disabled={reading} class={reading ? 'is-spin' : ''} />
      {open && (
        <div class="popover lab-import-pop" ref={ref}>
          <button type="button" class="lab-preset" onClick={() => pick({}, (f) => void read(f))}>
            <Icon path={I.mdiFileMultipleOutline} size={26} />
            <span>檔案 / ZIP</span>
          </button>
          <button type="button" class="lab-preset" onClick={() => pick({ folder: true }, (f) => void read(f))}>
            <Icon path={I.mdiFolderOutline} size={26} />
            <span>資料夾</span>
          </button>
        </div>
      )}
      {report && (
        <ImportDialog studio={studio} report={report} onClose={(w) => { setReport(null); if (w !== undefined) onDone(w ?? undefined); }} />
      )}
    </div>
  );
}

function ImportDialog({ studio, report, onClose }: { studio: Studio; report: ImportReport; onClose: (w?: Work | null) => void }) {
  const s = summary(report);
  const [chosen, setChosen] = useState(() => new Set(report.items.flatMap((it, i) => (it.value ? [i] : []))));
  const [publish, setPublish] = useState(false);
  const [busy, setBusy] = useState(false);
  const toggle = (i: number) => setChosen((c) => { const n = new Set(c); if (n.has(i)) n.delete(i); else n.add(i); return n; });

  const run = async () => {
    setBusy(true);
    try {
      const { LabHooks } = await import('./hooks');
      const r = await commitImport(report, chosen, { publish }, studio.catalog, (m) => LabHooks.publishMaterial(studio.catalog, m));
      const parts = [r.drafts && `${r.drafts} 件草稿`, r.published && `${r.published} 件已發布`].filter(Boolean);
      if (r.failed.length) await dialogs.alert(`${parts.join('、') || '沒有匯入任何家具'}\n${r.failed.map((f) => `${f.name}：${f.message}`).join('\n')}`);
      else toast(`已匯入 ${parts.join('、')}`);
      onClose(r.first ?? null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="modal-back" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div class="dialog import-dialog" role="dialog" aria-modal="true" aria-label="匯入報告">
        <div class="import-stats">
          <span class="import-stat st-ok" data-tip="可以匯入"><Icon path={I.mdiCheckCircleOutline} size={18} />{s.ok}</span>
          <span class="import-stat st-error" data-tip="無法匯入"><Icon path={I.mdiAlertCircleOutline} size={18} />{s.failed}</span>
          <span class="import-stat st-review" data-tip="需要人工檢查"><Icon path={I.mdiEyeOutline} size={18} />{s.review}</span>
          <span class="import-stat st-dup" data-tip="重複 ID"><Icon path={I.mdiContentDuplicate} size={18} />{s.duplicates}</span>
          <span class="grow" />
          <IconButton icon={I.mdiContentCopy} label="複製報告" size="sm" onClick={async () => {
            try { await navigator.clipboard.writeText(formatReport(report)); toast('已複製'); } catch { toast('無法存取剪貼簿'); }
          }} />
        </div>
        <div class="import-list">
          {(report.manifest || report.rooms.length > 0) && (
            <div class="import-row">
              <Icon path={I.mdiPackageVariantClosed} size={20} />
              <div class="import-main"><ul><li class="is-review">這是家具包：系列、示範房間與版本更新請從家具收藏圖鑑匯入；這裡只匯入家具與材質</li></ul></div>
            </div>
          )}
          {report.fileErrors.map((e) => (
            <div class="import-row is-error">
              <Icon path={I.mdiFileAlertOutline} size={20} />
              <div class="import-main"><b>{e.path || '檔案'}</b><ul><li class="is-error">{e.message}</li></ul></div>
            </div>
          ))}
          {report.items.map((it, i) => {
            const on = chosen.has(i);
            return (
              <div class={`import-row ${it.value ? '' : 'is-error'}`}>
                <button type="button" class={`import-check ${on ? 'is-on' : ''}`} role="checkbox" aria-checked={on} aria-label={it.name || it.id}
                  disabled={!it.value} onClick={() => toggle(i)}>
                  <Icon path={!it.value ? I.mdiCloseCircleOutline : on ? I.mdiCheckboxMarked : I.mdiCheckboxBlankOutline} size={22} />
                </button>
                <div class="import-main">
                  <div class="import-name">
                    <Icon path={it.kind === 'material' ? I.mdiWallpaper : I.mdiSofaOutline} size={16} />
                    <b>{it.name || '—'}</b>
                    <code>{it.id || '—'}</code>
                    {it.duplicate && <span class={`import-badge dup-${it.duplicate}`} data-tip="重複 ID"><Icon path={I.mdiContentDuplicate} size={14} /></span>}
                  </div>
                  <div class="import-where">{it.where}</div>
                  {(it.issues.length > 0 || it.review.length > 0) && (
                    <ul>
                      {it.issues.map((x) => <li class={`is-${x.level}`}>{formatIssue(x)}</li>)}
                      {it.review.map((x) => <li class="is-review">{x}</li>)}
                    </ul>
                  )}
                </div>
              </div>
            );
          })}
          {report.unused.length > 0 && (
            <div class="import-row">
              <Icon path={I.mdiImageOffOutline} size={20} />
              <div class="import-main"><ul><li class="is-warn">{report.unused.join('、')}</li></ul></div>
            </div>
          )}
        </div>
        <div class="dialog-actions import-actions">
          <Toggle on={publish} icon={I.mdiPublish} label="新家具直接發布（重複 ID 的仍會成為草稿）" onChange={setPublish} />
          <span class="grow" />
          <button type="button" class="tbtn" disabled={busy} onClick={() => onClose()}>取消</button>
          <button type="button" class="tbtn tone-accent" disabled={busy || !chosen.size} onClick={run}>
            <Icon path={I.mdiTrayArrowDown} size={18} />
            <span>{chosen.size}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function ExportButton({ studio, work }: { studio: Studio; work: Work }) {
  const [busy, setBusy] = useState(false);
  return (
    <IconButton icon={I.mdiTrayArrowUp} label="匯出（家具檔 ZIP）" disabled={busy} onClick={async () => {
      setBusy(true);
      try {
        const zip = await exportItems([work.data], studio.catalog);
        downloadBlob(new Blob([zip as BlobPart], { type: 'application/zip' }), `${safeFileName(work.data.name)}.zip`);
      } catch (e) {
        void dialogs.alert((e as Error).message || '匯出失敗');
      } finally {
        setBusy(false);
      }
    }} />
  );
}
