/**
 * WORLD BACKUP & data (STAGE 4.6), opened from the room list:
 *
 * - storage: what each kind of content uses, the browser estimate, the last full backup, a gentle
 *   reminder and a safe cleanup of images nothing refers to (src/data/worldCare.ts);
 * - export: full / light / selective, always showing what is in and what is left out;
 * - restore: a preview first (nothing is written), then merge, a selective merge or a full
 *   replace (src/data/backup.ts, src/data/worldMerge.ts). Every write is one transaction.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useStudio } from './hooks';
import { Icon, IconButton, Segmented, TextButton, Toggle } from './components/controls';
import { dialogs, toast } from './components/overlays';
import * as I from './icons';
import {
  backupContent, canReplace, countWorld, exportWorld, parseBackup, readWorld, restoreMerge, restoreReplace, worldBytes,
  type BackupCounts, type BackupMode, type BackupPreview, type KnownContent, type WorldSnapshot,
} from '../data/backup';
import { mergeWorlds, selectWorld, COPY_SUFFIX, MERGE_KINDS, type ConflictPolicy, type MergeKind, type MergeResult, type WorldSelection } from '../data/worldMerge';
import {
  backupReminder, cleanUnused, findUnused, readIndex, storageEstimate, worldUsage, USAGE_KINDS, type UsageKind, type WorldIndex,
} from '../data/worldCare';
import { downloadBlob } from '../render/photo';
import { FLOORS, WALLPAPERS } from '../art/materials';
import { exteriorById } from '../content/exteriors';
import type { FurnitureCatalog } from '../data/catalog';
import type { Studio } from '../studio/studio';

const MAX_BACKUP_BYTES = 1024 * 1024 * 1024;
type Rec = Record<string, unknown>;

export function knownContent(catalog: FurnitureCatalog): KnownContent {
  return {
    furniture: (id) => catalog.isBuiltIn(id),
    material: (id) => FLOORS.some((m) => m.id === id) || WALLPAPERS.some((m) => m.id === id),
    exterior: (id) => !!exteriorById(id),
  };
}

export const formatBytes = (n: number) =>
  n >= 1024 * 1024 * 1024 ? `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
    : n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(n ? 1 : 0, Math.round(n / 1024))} KB`;

const when = (t: number | string | undefined) => (t ? new Date(t).toLocaleString() : '');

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

const USAGE_META: Record<UsageKind, { icon: string; label: string; color: string }> = {
  rooms: { icon: I.mdiHomeOutline, label: '房間與快照', color: '#f2788f' },
  furniture: { icon: I.mdiSofaOutline, label: '自製家具、地板與系列', color: '#f6a45c' },
  photos: { icon: I.mdiImageAlbum, label: '照片', color: '#7bb6e8' },
  drafts: { icon: I.mdiPencilRuler, label: '工坊草稿', color: '#a991e0' },
  blueprints: { icon: I.mdiLayersTripleOutline, label: '藍圖', color: '#5cc2a0' },
  settings: { icon: I.mdiCogOutline, label: '偏好設定', color: '#c9b3a4' },
  unused: { icon: I.mdiBroom, label: '沒有使用的圖片', color: '#e2d3c6' },
};

const MERGE_META: Record<MergeKind, { icon: string; label: string }> = {
  rooms: { icon: I.mdiHomeOutline, label: '房間' },
  snapshots: { icon: I.mdiBackupRestore, label: '房間快照' },
  furniture: { icon: I.mdiSofaOutline, label: '自製家具' },
  materials: { icon: I.mdiTextureBox, label: '自製地板與壁紙' },
  collections: { icon: I.mdiShapeOutline, label: '系列' },
  blueprints: { icon: I.mdiLayersTripleOutline, label: '藍圖' },
  photos: { icon: I.mdiImageAlbum, label: '照片' },
  drafts: { icon: I.mdiPencilRuler, label: '工坊草稿' },
  assets: { icon: I.mdiImageMultipleOutline, label: '圖片' },
};

const MODE_TEXT: Record<BackupMode, string> = { full: '完整', light: '輕量', selective: '選擇' };
const NO_SELECTION: WorldSelection = { rooms: [], collections: [], blueprints: [], photos: false, settings: false };

const kvOf = <T,>(w: { kv: Array<[string, unknown]> }, k: string, d: T): T => (w.kv.find(([x]) => x === k)?.[1] as T) ?? d;
const lastFullOf = (w: WorldIndex) => kvOf(w, 'lastFullBackupAt', 0) || kvOf(w, 'lastBackupAt', 0);
const nameOf = (r: Rec) => String(r.name ?? r.id);

/** Index → a snapshot with empty image bytes (enough for choosing and counting). */
const asWorld = (i: WorldIndex): WorldSnapshot => ({ records: i.records, kv: i.kv, assets: i.assets.map((a) => ({ id: a.id, type: '', createdAt: a.createdAt, bytes: new Uint8Array(0) })) });

/** Room-list button; a quiet dot when a full backup would be a good idea. */
export function BackupButton({ onOpen }: { onOpen: () => void }) {
  const [remind, setRemind] = useState(false);
  useEffect(() => {
    let alive = true;
    void readIndex().then((i) => { if (alive) setRemind(backupReminder(i, lastFullOf(i))); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return (
    <span class="backup-btn">
      <IconButton icon={I.mdiArchiveOutline} label="備份與資料" onClick={onOpen} />
      {remind && <span class="backup-dot" />}
    </span>
  );
}

type Tab = 'usage' | 'export' | 'restore';

export function DataPanel({ onClose }: { onClose: () => void }) {
  const [, studio] = useStudio();
  const [tab, setTab] = useState<Tab>('usage');
  const [index, setIndex] = useState<WorldIndex | null>(null);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      await studio.saveNow();
      const i = await readIndex();
      if (alive) setIndex(i);
    })();
    return () => { alive = false; };
  }, [tick]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || dialogs.isOpen() || busy) return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [busy]);

  const doExport = async (mode: BackupMode, selection?: WorldSelection) => {
    setBusy(true);
    try {
      await studio.saveNow();
      const { blob, name } = await exportWorld(mode, selection);
      downloadBlob(blob, name);
      toast(`已匯出${mode === 'full' ? '完整備份' : mode === 'light' ? '輕量備份' : '部分備份'}（${formatBytes(blob.size)}）`);
      setTick((t) => t + 1);
      return true;
    } catch (e) {
      console.error(e);
      toast('匯出失敗');
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="world data-panel" role="dialog" aria-modal="true" aria-label="備份與資料" onPointerDown={(e) => e.stopPropagation()}>
      <div class="world-head">
        <IconButton icon={I.mdiArrowLeft} label="返回" disabled={busy} onClick={onClose} />
        <Icon path={I.mdiArchiveOutline} size={24} />
        <div class="grow" />
        <Segmented<Tab>
          label="備份與資料"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'usage', icon: I.mdiHarddisk, label: '儲存空間' },
            { value: 'export', icon: I.mdiArchiveArrowDownOutline, label: '匯出備份' },
            { value: 'restore', icon: I.mdiArchiveArrowUpOutline, label: '從備份還原' },
          ]}
        />
      </div>
      <div class="data-body">
        {!index ? <div class="data-wait"><span class="spinner" /></div>
          : tab === 'usage' ? <UsageView index={index} busy={busy} setBusy={setBusy} onExportFull={() => void doExport('full')} onChanged={() => setTick((t) => t + 1)} studio={studio} />
          : tab === 'export' ? <ExportView index={index} busy={busy} onExport={(m, s) => void doExport(m, s)} />
          : <RestoreView index={index} busy={busy} setBusy={setBusy} studio={studio} onExportFirst={() => doExport('full')} />}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ storage

function UsageView({ index, busy, setBusy, onExportFull, onChanged, studio }: {
  index: WorldIndex; busy: boolean; setBusy: (b: boolean) => void; onExportFull: () => void; onChanged: () => void; studio: Studio;
}) {
  const usage = useMemo(() => worldUsage(index), [index]);
  const unused = useMemo(() => findUnused(index), [index]);
  const thumbBytes = unused.bytes - unused.assets.reduce((s, a) => s + a.size, 0);
  const [est, setEst] = useState<{ usage: number; quota: number } | undefined>();
  useEffect(() => { void storageEstimate().then(setEst); }, [index]);
  const lastFull = lastFullOf(index);
  const remind = backupReminder(index, lastFull);
  const counts: Partial<Record<UsageKind, number>> = {
    rooms: usage.counts.rooms, furniture: usage.counts.furniture, photos: usage.counts.photos, drafts: usage.counts.drafts, blueprints: usage.counts.blueprints,
  };

  const clean = async () => {
    const n = unused.assets.length + unused.thumbs.length;
    const ok = await dialogs.confirm({
      message: `移除 ${unused.assets.length} 張沒有任何地方使用的圖片${unused.thumbs.length ? `與 ${unused.thumbs.length} 張已刪除房間的縮圖` : ''}（${formatBytes(unused.bytes)}）？`,
      ok: '清理',
    });
    if (!ok || !n) return;
    setBusy(true);
    try {
      await studio.saveNow();
      const done = await cleanUnused();
      toast(`已清理 ${formatBytes(done.bytes)}`);
      onChanged();
    } catch (e) {
      console.error(e);
      toast('清理失敗，沒有刪除任何東西');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="data-col">
      <section class="data-card">
        <div class="usage-total">
          <Icon path={I.mdiDatabaseOutline} size={22} />
          <b>{formatBytes(usage.total)}</b>
          {est && (
            <span class="usage-browser" data-tip="瀏覽器儲存空間：已使用 / 可用上限">
              <Icon path={I.mdiHarddisk} size={16} />{formatBytes(est.usage)} / {formatBytes(est.quota)}
            </span>
          )}
        </div>
        <div class="usage-bar" aria-hidden="true">
          {USAGE_KINDS.map((k) => usage.bytes[k] > 0 && (
            <span key={k} style={{ flexGrow: usage.bytes[k], background: USAGE_META[k].color }} />
          ))}
        </div>
        <ul class="usage-list">
          {USAGE_KINDS.map((k) => (
            <li key={k} aria-label={`${USAGE_META[k].label}：${formatBytes(usage.bytes[k])}`}>
              <span class="usage-key" style={{ background: USAGE_META[k].color }} />
              <Icon path={USAGE_META[k].icon} size={18} />
              <span class="usage-label">{USAGE_META[k].label}</span>
              {counts[k] !== undefined && <span class="usage-count">{counts[k]}</span>}
              <span class="usage-bytes">{formatBytes(usage.bytes[k])}</span>
            </li>
          ))}
        </ul>
      </section>

      <section class={`data-card data-row ${remind ? 'is-remind' : ''}`}>
        <Icon path={remind ? I.mdiArchiveArrowDownOutline : I.mdiArchiveCheckOutline} size={22} />
        <div class="data-row-text">
          <span data-tip="上次完整備份">{lastFull ? when(lastFull) : '還沒有完整備份'}</span>
          {remind && <small>{lastFull ? '之後多了不少變化，有空時可以備份一下' : '有空時可以備份一下'}</small>}
        </div>
        <TextButton tone={remind ? 'accent' : 'default'} disabled={busy} onClick={onExportFull}>完整備份</TextButton>
      </section>

      <section class="data-card data-row">
        <Icon path={I.mdiBroom} size={22} />
        <div class="data-row-text">
          <span>{unused.assets.length + unused.thumbs.length ? `${unused.assets.length + unused.thumbs.length} · ${formatBytes(unused.bytes)}` : '沒有可清理的圖片'}</span>
          <small>{usage.bytes.unused > unused.bytes - thumbBytes
            ? '只移除房間、家具、草稿、藍圖、快照、照片與封面都沒有用到的圖片；一天內新增的圖片會先保留'
            : '只移除房間、家具、草稿、藍圖、快照、照片與封面都沒有用到的圖片'}</small>
        </div>
        <TextButton disabled={busy || !(unused.assets.length + unused.thumbs.length)} onClick={() => void clean()}>清理</TextButton>
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ export

function ExportView({ index, busy, onExport }: { index: WorldIndex; busy: boolean; onExport: (m: BackupMode, s?: WorldSelection) => void }) {
  const [mode, setMode] = useState<BackupMode>('full');
  const [sel, setSel] = useState<WorldSelection>(NO_SELECTION);
  const world = useMemo(() => asWorld(index), [index]);
  const sizes = useMemo(() => new Map(index.assets.map((a) => [a.id, a.size])), [index]);
  const plan = useMemo(() => {
    const { world: part, included } = backupContent(world, mode, sel);
    const auto = mode === 'selective' ? selectWorld(world, sel, []).auto : undefined;
    const bytes = new TextEncoder().encode(JSON.stringify([part.records, part.kv])).length + part.assets.reduce((s, a) => s + (sizes.get(a.id) ?? 0), 0);
    return { counts: countWorld(part), included, auto, bytes };
  }, [world, mode, sel]);
  const empty = mode === 'selective' && !sel.rooms.length && !sel.collections.length && !sel.blueprints.length && !sel.photos && !sel.settings;

  const R = index.records;
  const rooms = R.rooms.filter((r) => !r.snapshot);
  const series = R.collections.filter((c) => !c.builtIn && c.name);
  const inc = plan.included;
  const chips: Array<{ on: boolean; label: string }> = [
    { on: plan.counts.rooms > 0 || mode !== 'selective', label: '房間與快照' },
    { on: plan.counts.furniture + plan.counts.materials > 0 || mode !== 'selective', label: '自製家具與地板' },
    { on: plan.counts.collections > 0 || mode !== 'selective', label: '系列' },
    { on: plan.counts.blueprints > 0 || mode !== 'selective', label: '藍圖' },
    { on: inc.drafts, label: '工坊草稿' },
    { on: inc.photos, label: '相簿照片' },
    { on: inc.thumbnails && (mode !== 'selective' || plan.counts.rooms > 0), label: '房間縮圖' },
    { on: inc.settings, label: '偏好設定' },
    { on: inc.unusedImages, label: '沒有使用的圖片' },
  ];

  return (
    <div class="data-col">
      <section class="data-card">
        <Segmented<BackupMode>
          label="備份方式"
          value={mode}
          onChange={setMode}
          options={(['full', 'light', 'selective'] as const).map((m) => ({ value: m, text: MODE_TEXT[m], label: m === 'full' ? '完整備份：全部內容' : m === 'light' ? '輕量備份：不含照片、縮圖與沒用到的圖片' : '選擇要備份的內容' }))}
        />
        <ul class="incl-list">
          {chips.map((c) => (
            <li key={c.label} class={c.on ? 'is-on' : ''}>
              <Icon path={c.on ? I.mdiCheck : I.mdiMinus} size={16} />{c.label}
            </li>
          ))}
        </ul>
      </section>

      {mode === 'selective' && (
        <>
          <PickList icon={I.mdiHomeOutline} label="房間" items={rooms} value={sel.rooms} onChange={(v) => setSel({ ...sel, rooms: v })} />
          {series.length > 0 && <PickList icon={I.mdiShapeOutline} label="系列" items={series} value={sel.collections} onChange={(v) => setSel({ ...sel, collections: v })} />}
          {R.blueprints.length > 0 && <PickList icon={I.mdiLayersTripleOutline} label="藍圖" items={R.blueprints} value={sel.blueprints} onChange={(v) => setSel({ ...sel, blueprints: v })} />}
          <section class="data-card data-toggles">
            <Toggle icon={I.mdiImageAlbum} label="相簿照片" on={sel.photos} onChange={(v) => setSel({ ...sel, photos: v })} />
            <Toggle icon={I.mdiCogOutline} label="偏好設定" on={sel.settings} onChange={(v) => setSel({ ...sel, settings: v })} />
          </section>
        </>
      )}

      <section class="data-card">
        <CountGrid counts={plan.counts} />
        {plan.auto && plan.auto.furniture + plan.auto.materials + plan.auto.collections + plan.auto.snapshots > 0 && (
          <p class="auto-note" data-tip="選擇的內容需要它們，自動一起備份">
            <Icon path={I.mdiPlusCircleOutline} size={16} />
            {[
              plan.auto.furniture && `家具 ${plan.auto.furniture}`,
              plan.auto.materials && `地板與壁紙 ${plan.auto.materials}`,
              plan.auto.collections && `系列 ${plan.auto.collections}`,
              plan.auto.snapshots && `快照 ${plan.auto.snapshots}`,
            ].filter(Boolean).join(' · ')}
          </p>
        )}
        <div class="data-actions">
          {!empty && <span class="data-size" data-tip="預估檔案大小"><Icon path={I.mdiHarddisk} size={16} />{formatBytes(plan.bytes)}</span>}
          <TextButton tone="accent" disabled={busy || empty} onClick={() => onExport(mode, mode === 'selective' ? sel : undefined)}>
            <Icon path={I.mdiArchiveArrowDownOutline} size={18} />匯出
          </TextButton>
        </div>
      </section>
    </div>
  );
}

function CountGrid({ counts, from }: { counts: BackupCounts; from?: BackupCounts }) {
  return (
    <ul class="count-grid">
      {ROWS.filter((r) => from || counts[r.key] > 0).map((r) => (
        <li key={r.key} class={from && from[r.key] !== counts[r.key] ? 'is-diff' : ''} data-tip={r.label}
          aria-label={from ? `${r.label}：目前 ${from[r.key]}，備份 ${counts[r.key]}` : `${r.label}：${counts[r.key]}`}>
          <Icon path={r.icon} size={18} />
          {from && <><span class="num is-from">{from[r.key]}</span><Icon path={I.mdiArrowRight} size={14} /></>}
          <span class="num">{counts[r.key]}</span>
        </li>
      ))}
    </ul>
  );
}

function PickList({ icon, label, items, value, onChange }: { icon: string; label: string; items: Rec[]; value: string[]; onChange: (v: string[]) => void }) {
  const on = new Set(value);
  const all = items.length > 0 && items.every((r) => on.has(String(r.id)));
  const sorted = useMemo(() => [...items].sort((a, b) => nameOf(a).localeCompare(nameOf(b)) || Number(a.version ?? 0) - Number(b.version ?? 0)), [items]);
  // same names (blueprint versions, rooms called alike) get their version or a short id
  const twins = useMemo(() => {
    const seen = new Map<string, number>();
    for (const r of items) seen.set(nameOf(r), (seen.get(nameOf(r)) ?? 0) + 1);
    return seen;
  }, [items]);
  const shown = (r: Rec) => (twins.get(nameOf(r))! > 1 ? `${nameOf(r)} ${r.version ? `v${r.version}` : `#${String(r.id).slice(-4)}`}` : nameOf(r));
  return (
    <section class="data-card pick-list">
      <div class="pick-head">
        <Icon path={icon} size={20} />
        <span data-tip={label} class="pick-count">{value.length} / {items.length}</span>
        <div class="grow" />
        <IconButton icon={all ? I.mdiCheckboxMarked : I.mdiSelectAll} size="sm" label={all ? '全部取消' : '全選'} active={all}
          onClick={() => onChange(all ? [] : items.map((r) => String(r.id)))} />
      </div>
      <div class="pick-items" role="group" aria-label={label}>
        {sorted.map((r) => {
          const id = String(r.id);
          const checked = on.has(id);
          return (
            <button key={id} type="button" role="checkbox" aria-checked={checked} aria-label={shown(r)} class={`pick-item ${checked ? 'is-on' : ''}`}
              onClick={() => onChange(checked ? value.filter((x) => x !== id) : [...value, id])}>
              <Icon path={checked ? I.mdiCheckboxMarked : I.mdiCheckboxBlankOutline} size={18} />
              <span>{shown(r)}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ restore

type RestoreMode = 'merge' | 'pick' | 'replace';

function RestoreView({ index, busy, setBusy, studio, onExportFirst }: {
  index: WorldIndex; busy: boolean; setBusy: (b: boolean) => void; studio: Studio; onExportFirst: () => Promise<boolean>;
}) {
  const [file, setFile] = useState<{ p: BackupPreview; current: WorldSnapshot; name: string } | null>(null);
  const [mode, setMode] = useState<RestoreMode>('merge');
  const [policy, setPolicy] = useState<ConflictPolicy>('keepBoth');
  const [sel, setSel] = useState<WorldSelection>(NO_SELECTION);
  const [plan, setPlan] = useState<MergeResult | null>(null);
  const [free, setFree] = useState<number | undefined>();
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const pick = async (f: File) => {
    setBusy(true);
    try {
      if (f.size > MAX_BACKUP_BYTES) { await dialogs.alert('檔案太大，無法讀取'); return; }
      const p = await parseBackup(new Uint8Array(await f.arrayBuffer()), knownContent(studio.catalog));
      await studio.saveNow();
      const current = await readWorld();
      const est = await storageEstimate();
      setFree(est ? est.quota - est.usage : undefined);
      setMode('merge');
      setSel(NO_SELECTION);
      setFile({ p, current, name: f.name });
    } catch (e) {
      console.error(e);
      await dialogs.alert('無法讀取這個檔案');
    } finally {
      setBusy(false);
    }
  };

  // the merge plan: computed (never written) whenever the choice changes
  useEffect(() => {
    setPlan(null);
    if (!file?.p.world || mode === 'replace') return;
    let alive = true;
    const w = file.p.world;
    let incoming = w;
    if (mode === 'pick') {
      const part = selectWorld(w, sel, w.assets.map((a) => a.id));
      incoming = { records: part.records, kv: part.kv, assets: w.assets.filter((a) => part.assetIds.has(a.id)) };
    }
    void mergeWorlds(file.current, incoming, policy).then((r) => { if (alive) setPlan(r); });
    return () => { alive = false; };
  }, [file, mode, policy, sel]);

  if (!file) {
    return (
      <div class="data-col">
        <button
          type="button"
          class={`drop-zone ${drag ? 'is-drag' : ''}`}
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer?.files?.[0]; if (f) void pick(f); }}
        >
          {busy ? <span class="spinner" /> : <Icon path={I.mdiFileImportOutline} size={40} />}
          <span>選擇備份檔</span>
        </button>
        <input ref={fileRef} type="file" accept=".zip,application/zip" hidden onChange={(e) => {
          const f = (e.target as HTMLInputElement).files?.[0];
          (e.target as HTMLInputElement).value = '';
          if (f) void pick(f);
        }} />
      </div>
    );
  }

  const { p, current } = file;
  const m = p.manifest;
  const errors = p.problems.filter((x) => x.level === 'error');
  const warns = p.problems.filter((x) => x.level === 'warn');
  const replaceOk = canReplace(p);
  const close = () => { setFile(null); setPlan(null); };
  const need = mode === 'replace' ? (p.world ? worldBytes(p.world) : 0) : plan ? worldBytes(plan.add) : 0;
  const tight = free !== undefined && need > free;

  const merge = async () => {
    if (!plan) return;
    setBusy(true);
    studio.freeze();
    try {
      await restoreMerge(plan.add);
      location.reload();
    } catch (e) {
      studio.freeze(false);
      setBusy(false);
      await dialogs.alert((e as Error).message || '合併失敗，目前的世界沒有變更');
    }
  };
  const replace = async () => {
    if (!p.world) return;
    const cur = countWorld(current);
    const stale = Math.max(0, ...current.records.rooms.map((r) => Number(r.updatedAt) || 0)) > (lastFullOf(index) || 0);
    const choice = await dialogs.choose({
      message: `以備份取代目前的世界？目前的 ${cur.rooms} 個房間與所有自製內容都會被取代，無法復原。`,
      options: [
        { id: 'export', text: '先匯出目前世界，再取代', tone: stale ? 'accent' : 'default' },
        { id: 'replace', text: '直接取代', tone: 'danger' },
      ],
    });
    if (!choice) return;
    if (choice === 'export' && !(await onExportFirst())) return;
    setBusy(true);
    studio.freeze();
    try {
      await restoreReplace(p.world);
      location.reload();
    } catch (e) {
      studio.freeze(false);
      setBusy(false);
      await dialogs.alert((e as Error).message || '還原失敗，目前的世界沒有變更');
    }
  };

  return (
    <div class="data-col">
      <section class="data-card">
        <div class="restore-file">
          <Icon path={I.mdiFolderZipOutline} size={22} />
          <span class="restore-name">{file.name}</span>
          <IconButton icon={I.mdiClose} size="sm" tone="ghost" label="換一個檔案" disabled={busy} onClick={close} />
        </div>
        {p.fatal ? (
          <p class="restore-fatal"><Icon path={I.mdiAlertCircleOutline} size={20} />{p.fatal}</p>
        ) : (
          <dl class="restore-facts">
            <div data-tip="備份日期" class="is-date"><dt><Icon path={I.mdiCalendarClock} size={18} /></dt><dd>{when(m?.createdAt)}</dd></div>
            <div data-tip="備份方式"><dt><Icon path={I.mdiArchiveOutline} size={18} /></dt><dd>{m ? (m.mode === 'selective' ? '部分備份' : `${MODE_TEXT[m.mode]}備份`) : ''}</dd></div>
            <div data-tip="建立備份的遊戲版本 · 資料格式版本"><dt><Icon path={I.mdiGamepadVariantOutline} size={18} /></dt><dd>v{m?.gameVersion} · {m?.formatVersion}</dd></div>
            <div data-tip="檔案大小"><dt><Icon path={I.mdiHarddisk} size={18} /></dt><dd>{formatBytes(p.bytes)}</dd></div>
            <div data-tip="完整性檢查" class={errors.length ? 'is-bad' : 'is-ok'}>
              <dt><Icon path={errors.length ? I.mdiAlertCircleOutline : I.mdiShieldCheckOutline} size={18} /></dt>
              <dd>{errors.length ? `${errors.length} 個問題` : '檔案完整'}</dd>
            </div>
          </dl>
        )}
      </section>

      {!p.fatal && p.world && (
        <>
          <section class="data-card">
            <CountGrid counts={p.counts} from={countWorld(current)} />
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
          </section>

          <section class="data-card">
            <Segmented<RestoreMode>
              label="還原方式"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'merge', text: '合併', label: '合併：保留目前的世界，加入備份的內容' },
                { value: 'pick', text: '選擇', label: '只加入選擇的內容' },
                ...(replaceOk ? [{ value: 'replace' as const, text: '取代', label: '以備份取代整個目前的世界' }] : []),
              ]}
            />
          </section>

          {mode === 'pick' && (
            <>
              <PickList icon={I.mdiHomeOutline} label="房間" items={p.world.records.rooms.filter((r) => !r.snapshot)} value={sel.rooms} onChange={(v) => setSel({ ...sel, rooms: v })} />
              {p.world.records.collections.some((c) => !c.builtIn && c.name) && (
                <PickList icon={I.mdiShapeOutline} label="系列" items={p.world.records.collections.filter((c) => !c.builtIn && c.name)} value={sel.collections} onChange={(v) => setSel({ ...sel, collections: v })} />
              )}
              {p.world.records.blueprints.length > 0 && (
                <PickList icon={I.mdiLayersTripleOutline} label="藍圖" items={p.world.records.blueprints} value={sel.blueprints} onChange={(v) => setSel({ ...sel, blueprints: v })} />
              )}
              <section class="data-card data-toggles">
                {p.world.records.photos.length > 0 && <Toggle icon={I.mdiImageAlbum} label="相簿照片" on={sel.photos} onChange={(v) => setSel({ ...sel, photos: v })} />}
                {p.world.kv.length > 0 && <Toggle icon={I.mdiCogOutline} label="偏好設定" on={sel.settings} onChange={(v) => setSel({ ...sel, settings: v })} />}
              </section>
            </>
          )}

          <section class="data-card">
            {mode === 'replace' ? <ReplaceRooms backup={p.world} current={current} /> : <MergeSummary plan={plan} policy={policy} onPolicy={setPolicy} />}
            {tight && <p class="restore-fatal"><Icon path={I.mdiAlertCircleOutline} size={18} />瀏覽器空間可能不夠（需要約 {formatBytes(need)}）</p>}
            <div class="data-actions">
              {(mode === 'replace' || (plan && hasAdds(plan))) && <span class="data-size" data-tip="預估寫入大小"><Icon path={I.mdiHarddisk} size={16} />{formatBytes(need)}</span>}
              {mode === 'replace' ? (
                <TextButton tone="danger" disabled={busy} onClick={() => void replace()}><Icon path={I.mdiFileReplaceOutline} size={18} />取代目前世界</TextButton>
              ) : (
                <TextButton tone="accent" disabled={busy || !plan || !hasAdds(plan)} onClick={() => void merge()}><Icon path={I.mdiSourceMerge} size={18} />加入目前世界</TextButton>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

const hasAdds = (r: MergeResult) => Object.values(r.add.records).some((l) => l.length > 0) || r.add.assets.length > 0 || r.add.kv.length > 0;

function MergeSummary({ plan, policy, onPolicy }: { plan: MergeResult | null; policy: ConflictPolicy; onPolicy: (p: ConflictPolicy) => void }) {
  if (!plan) return <div class="data-wait"><span class="spinner" /></div>;
  const rows = MERGE_KINDS.filter((k) => { const s = plan.report.stats[k]; return s.added + s.same + s.copied + s.kept > 0; });
  if (!rows.length) return <p class="merge-none"><Icon path={I.mdiCheckCircleOutline} size={18} />沒有選擇任何內容</p>;
  // records only: a clashing image id is always renamed, never a choice
  const conflicts = MERGE_KINDS.some((k) => k !== 'assets' && plan.report.stats[k].copied + plan.report.stats[k].kept > 0);
  const nothing = rows.every((k) => plan.report.stats[k].added + plan.report.stats[k].copied === 0);
  return (
    <>
      {conflicts && (
        <div class="policy-row">
          <Icon path={I.mdiSwapHorizontal} size={20} />
          <Segmented<ConflictPolicy>
            label="同一個項目兩邊不一樣時"
            value={policy}
            onChange={onPolicy}
            options={[
              { value: 'keepBoth', text: '兩份都保留', label: '兩份都保留：備份的那份名稱加上「（備份）」' },
              { value: 'keepCurrent', text: '保留目前的', label: '保留目前的，不加入備份的那份' },
            ]}
          />
        </div>
      )}
      {nothing && <p class="merge-none"><Icon path={I.mdiCheckCircleOutline} size={18} />{conflicts ? '沒有需要加入的內容' : '目前的世界已經有這些內容'}</p>}
      <table class="merge-table">
        <thead>
          <tr>
            <th />
            <th data-tip="新增"><Icon path={I.mdiPlusCircleOutline} size={18} /></th>
            <th data-tip="兩邊一樣，略過"><Icon path={I.mdiCheckCircleOutline} size={18} /></th>
            <th data-tip={policy === 'keepBoth' ? '不一樣，兩份都保留' : '不一樣，保留目前的'}><Icon path={policy === 'keepBoth' ? I.mdiContentDuplicate : I.mdiShieldCheckOutline} size={18} /></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((k) => {
            const s = plan.report.stats[k];
            return (
              <tr key={k} aria-label={`${MERGE_META[k].label}：新增 ${s.added}，相同 ${s.same}，不一樣 ${s.copied + s.kept}`}>
                <td data-tip={MERGE_META[k].label}><Icon path={MERGE_META[k].icon} size={18} /></td>
                <td class={`num ${s.added ? 'is-add' : ''}`}>{s.added || ''}</td>
                <td class="num">{s.same || ''}</td>
                <td class="num">{s.copied + s.kept || ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {plan.report.copies.filter((c) => c.kind !== 'assets').length > 0 && (
        <div class="restore-rooms">
          {plan.report.copies.filter((c) => c.kind !== 'assets').map((c) => (
            <span key={`${c.kind}:${c.to}`} class="restore-room is-new" data-tip={MERGE_META[c.kind].label}>
              <Icon path={MERGE_META[c.kind].icon} size={14} />{c.name}{COPY_SUFFIX}
            </span>
          ))}
        </div>
      )}
    </>
  );
}

function ReplaceRooms({ backup, current }: { backup: WorldSnapshot; current: WorldSnapshot }) {
  const backupRooms = backup.records.rooms.filter((r) => !r.snapshot);
  const currentRooms = current.records.rooms.filter((r) => !r.snapshot);
  const backupIds = new Set(backupRooms.map((r) => String(r.id)));
  const currentIds = new Set(currentRooms.map((r) => String(r.id)));
  const rooms = [
    ...backupRooms.map((r) => ({ id: String(r.id), name: nameOf(r), state: currentIds.has(String(r.id)) ? 'keep' : 'new' })),
    ...currentRooms.filter((r) => !backupIds.has(String(r.id))).map((r) => ({ id: String(r.id), name: nameOf(r), state: 'gone' })),
  ];
  return (
    <div class="restore-rooms">
      {rooms.map((r) => (
        <span key={r.id} class={`restore-room is-${r.state}`} data-tip={r.state === 'gone' ? '取代後會消失' : r.state === 'new' ? '目前沒有' : undefined}>{r.name}</span>
      ))}
    </div>
  );
}
