/**
 * FURNITURE LAB: full screen workshop over ROOM STUDIO.
 * Library (left) · big preview (centre) · property panels (right). Mouse and touch.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import type { Studio } from '../studio/studio';
import type { CustomMaterial, FurnitureDefinition, ImageView, Rotation } from '../model/types';
import { Icon, IconButton, Segmented } from '../ui/components/controls';
import { dialogs, toast } from '../ui/components/overlays';
import { useDismiss } from '../ui/hooks';
import { useFurnitureThumb } from '../ui/thumbs';
import * as I from '@mdi/js';
import { LabPreview, REFS, type PreviewOptions, type RefId } from './preview';
import {
  discardDraft, ensureUserSeries, loadLibrary, newWork, quickIssues, saveDraft, validateWork, workFromDraft, workFromPublished,
  type LibItem, type Work,
} from './labStore';
import { PRESETS, newFurniture, newMaterial, type PresetId, viewsOf, setView } from './draft';
import { Panels, type PanelTab } from './LabPanels';
import { importImageFile, releaseDecoded, ImageImportError, originalPixels } from './imageIO';
import { opaqueBounds } from './imageOps';
import { defaultAlignment } from './draft';
import { formatIssue, type Issue } from '../model/furnitureSchema';
import { floorList, wallList } from '../art/materials';
import { newId } from '../model/room';
import { LabHooks } from './hooks';
import { materialFromUpload } from './LabMaterial';
import { draftsRepo } from '../data/repo';
import { moveRect, updateSurface } from './spatial';
import { RotationCompare } from './RotationCompare';
import { BriefView } from './BriefView';
import { isPackFile, startImport } from './LabImport';
import type { LocalRect } from '../model/types';

type Filter = 'all' | 'draft' | 'published' | 'archived';

export function LabApp({ studio, onClose }: { studio: Studio; onClose: () => void }) {
  const catalog = studio.catalog;
  const [lib, setLib] = useState<LibItem[]>([]);
  const [work, setWork] = useState<Work | null>(null);
  const [rot, setRot] = useState<Rotation>(0);
  const [variant, setVariant] = useState<string | undefined>(undefined);
  const [tab, setTab] = useState<PanelTab>('basic');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [libOpen, setLibOpen] = useState(() => window.innerWidth > 900);
  const [busy, setBusy] = useState(false);
  const [issues, setIssues] = useState<Issue[] | null>(null);
  const [view, setViewOpts] = useState<ViewOpts>({
    grid: true, footprint: true, collision: false, anchor: true, surfaces: true, heightBox: true, refs: [], background: 'check',
    floor: floorList()[0].id, wallpaper: wallList()[0].id, elevation: 0,
  });
  const [tests, setTests] = useState<PreviewOptions['tests']>([]);
  const [activeSurface, setActiveSurface] = useState<string | undefined>();
  const [activeVolume, setActiveVolume] = useState(0);
  const [briefOpen, setBriefOpen] = useState(false);
  const workRef = useRef(work);
  workRef.current = work;

  const refresh = async () => setLib(await loadLibrary(catalog));
  useEffect(() => {
    void (async () => {
      await refresh();
      // back from the test room: reopen the same work
      const r = LabHooks.resume;
      LabHooks.resume = null;
      if (!r) return;
      const rec = await draftsRepo.get(r.draftId);
      if (rec) await open(workFromDraft(rec));
      else if (r.publishedId) {
        const d = catalog.get(r.publishedId);
        if (d) await open(workFromPublished(d));
      }
    })();
    return () => releaseDecoded();
  }, []);

  // ---- autosave drafts (debounced); published items are only copied on first change
  useEffect(() => {
    if (!work || work.saved) return;
    const t = setTimeout(async () => {
      const cur = workRef.current;
      if (!cur || cur.saved) return;
      try {
        const saved = await saveDraft(cur);
        if (workRef.current?.data === cur.data) setWork(saved);
        void refresh();
      } catch (e) {
        console.error(e);
        toast('草稿儲存失敗');
      }
    }, 700);
    return () => clearTimeout(t);
  }, [work]);

  const update = (fn: (d: FurnitureDefinition | CustomMaterial) => FurnitureDefinition | CustomMaterial) => {
    setWork((w) => (w ? { ...w, data: { ...fn(w.data), updatedAt: Date.now() }, saved: false } : w));
  };
  const updateDef = (fn: (d: FurnitureDefinition) => FurnitureDefinition) => update((d) => ('custom' in d ? d : fn(d)));

  const def = work && work.kind === 'furniture' ? (work.data as FurnitureDefinition) : undefined;
  const mat = work && work.kind !== 'furniture' ? (work.data as CustomMaterial) : undefined;

  // keep rotation / variant valid for the current definition
  useEffect(() => {
    if (!def) return;
    if (def.placementType === 'wall' && rot > 1) setRot(0);
    if (variant && !def.variants.some((v) => v.id === variant)) setVariant(undefined);
  }, [def?.placementType, def?.variants.length]);

  // ---- open / create
  const open = async (w: Work) => {
    if (workRef.current && !workRef.current.saved && workRef.current.isDraft === false && workRef.current.publishedId === undefined) {
      const ok = await dialogs.confirm({ message: '還沒儲存的新家具會被捨棄', ok: '捨棄', danger: true });
      if (!ok) return;
    }
    setWork(w);
    setRot(0);
    setVariant(undefined);
    setTests([]);
    setActiveSurface(undefined);
    setActiveVolume(0);
    setTab(w.kind === 'furniture' ? 'basic' : 'material');
    setIssues(null);
    if (window.innerWidth <= 900) setLibOpen(false);
  };
  const create = (preset: PresetId) => {
    if (preset === 'floor' || preset === 'wallpaper') void open(newWork(preset, newMaterial(preset)));
    else {
      const d = newFurniture(preset);
      void open(newWork('furniture', d));
      setTab(d.art.kind === 'part' ? 'size' : 'image');
    }
  };

  // ---- images: drop / paste / pick into the current rotation (or material)
  const importInto = async (file: File) => {
    const w = workRef.current;
    if (!w) return toast('先新增或選擇一件家具');
    setBusy(true);
    try {
      const info = await importImageFile(file);
      const recipe = { original: info.assetId, w: info.w, h: info.h };
      if (w.kind === 'furniture') {
        const d = w.data as FurnitureDefinition;
        if (d.art.kind !== 'image') return toast('積木與薄板的外觀由尺寸自動產生');
        const orig = await originalPixels(info.assetId);
        const bounds = opaqueBounds(orig) ?? { x: 0, y: 0, w: info.w, h: info.h };
        const r = d.placementType === 'wall' ? ((rot % 2) as Rotation) : rot;
        const al = defaultAlignment(bounds, d, r);
        const v: ImageView = { assetId: info.assetId, anchor: al.anchor, scale: al.scale, source: recipe };
        updateDef((x) => setView(x, r, v, variant));
        setTab('image');
      } else {
        const next = await materialFromUpload(w.data as CustomMaterial, info);
        update(() => next);
      }
      toast(`已匯入 ${info.w}×${info.h}px`);
    } catch (e) {
      void dialogs.alert(e instanceof ImageImportError ? e.message : '圖片匯入失敗');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
      if (f && !(e.target as HTMLElement)?.closest?.('input,textarea')) { e.preventDefault(); void importInto(f); }
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, [rot, variant]);

  const [dragOver, setDragOver] = useState(false);
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = [...(e.dataTransfer?.files ?? [])];
    if (files.some(isPackFile)) startImport(files);
    else if (files[0]) void importInto(files[0]);
  };

  // ---- save / publish / duplicate / remove
  const saveNow = async () => {
    if (!work) return;
    setWork(await saveDraft(work));
    void refresh();
    toast('草稿已儲存');
  };

  const publish = async () => {
    if (!work) return;
    setBusy(true);
    try {
      const { issues: found, value } = await validateWork(work);
      if (!value) { setIssues(found); return; }
      const now = Date.now();
      if (work.kind === 'furniture') {
        const d = { ...(value as FurnitureDefinition), updatedAt: now };
        const plan = await LabHooks.beforePublish(studio, d, work.publishedId);
        if (!plan) return;
        const target = plan.def;
        await ensureUserSeries(catalog, target.collectionId);
        await catalog.publish(target);
        await plan.after?.();
        await discardDraft(work);
        await open(workFromPublished(target));
      } else {
        const m = { ...(value as CustomMaterial), updatedAt: now };
        await LabHooks.publishMaterial(catalog, m);
        await discardDraft(work);
        await open(workFromPublished(m));
      }
      setIssues(found.length ? found : null);
      toast('已發布，可以在房間收藏欄使用');
      void refresh();
    } catch (e) {
      console.error(e);
      void dialogs.alert('發布失敗');
    } finally {
      setBusy(false);
    }
  };

  const duplicate = async () => {
    if (!work) return;
    const now = Date.now();
    const data = { ...JSON.parse(JSON.stringify(work.data)), id: newId(work.kind === 'furniture' ? 'lab' : 'mat'), name: `${work.data.name} 2`.slice(0, 40), createdAt: now, updatedAt: now };
    delete data.archived;
    const w = await saveDraft(newWork(work.kind, data));
    await open(w);
    void refresh();
    toast('已複製為新草稿');
  };

  const removeDraft = async () => {
    if (!work?.isDraft) return;
    const ok = await dialogs.confirm({ message: work.publishedId ? '捨棄這份修改？已發布的版本不受影響' : '刪除這份草稿？', ok: '刪除', danger: true });
    if (!ok) return;
    await discardDraft(work);
    setWork(work.publishedId ? workFromPublished((catalog.get(work.publishedId) ?? catalog.material(work.publishedId))!) : null);
    void refresh();
  };

  const archive = async (on: boolean) => {
    if (!work?.publishedId) return;
    if (on) {
      const n = work.kind === 'furniture' ? await LabHooks.usage(studio, work.publishedId) : 0;
      const ok = await dialogs.confirm({ message: `${n ? `${n} 個房間正在使用。` : ''}封存後收藏欄不再顯示；已經布置的房間不受影響，隨時可以取消封存`, ok: '封存' });
      if (!ok) return;
    }
    if (work.kind === 'furniture') await catalog.setArchived(work.publishedId, on);
    else await catalog.setMaterialArchived(work.publishedId, on);
    const d = work.kind === 'furniture' ? catalog.get(work.publishedId)! : catalog.material(work.publishedId)!;
    setWork(workFromPublished(d));
    void refresh();
  };

  // ---- library filtering
  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lib.filter((it) => {
      const data = it.kind === 'draft' ? it.rec.data : it.kind === 'published' ? it.def : it.mat;
      const archived = !!(data as { archived?: boolean }).archived;
      if (filter === 'draft' && it.kind !== 'draft') return false;
      if (filter === 'published' && (it.kind === 'draft' || archived)) return false;
      if (filter === 'archived' && !archived) return false;
      if (filter === 'all' && archived) return false;
      if (!q) return true;
      return `${data.name} ${(data.tags ?? []).join(' ')}`.toLowerCase().includes(q);
    });
  }, [lib, filter, query]);

  // ---- status
  const quick = work ? quickIssues(work) : [];
  const errors = quick.filter((i) => i.level === 'error');
  const status = !work ? null
    : !work.saved ? { icon: I.mdiCloudSyncOutline, text: '未儲存', tone: 'dirty' }
    : errors.length ? { icon: I.mdiAlertCircleOutline, text: `需要修正 ${errors.length}`, tone: 'error' }
    : work.isDraft ? { icon: I.mdiPencilCircleOutline, text: work.publishedId ? '修改中 · 可發布' : '草稿 · 可發布', tone: 'draft' }
    : work.publishedId ? { icon: I.mdiCheckCircleOutline, text: (work.data as { archived?: boolean }).archived ? '已封存' : '已發布', tone: 'ok' }
    : { icon: I.mdiCloudSyncOutline, text: '未儲存', tone: 'dirty' };

  const close = async () => {
    const w = workRef.current;
    if (w && !w.saved) { try { await saveDraft(w); } catch { /* reported by autosave */ } }
    onClose();
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (dialogs.isOpen()) return;
      if (e.key === 's' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void saveNow(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  return (
    <div
      class={`lab ${dragOver ? 'is-drop' : ''} ${libOpen ? 'lib-open' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragOver(false); }}
      onDrop={onDrop}
    >
      <header class="lab-head">
        <IconButton icon={I.mdiArrowLeft} label="回到房間" onClick={close} />
        <IconButton icon={I.mdiFormatListBulleted} label="家具收藏庫" active={libOpen} onClick={() => setLibOpen(!libOpen)} class="lab-lib-toggle" />
        <div class="lab-title">
          <Icon path={I.mdiHammerWrench} size={22} />
          <span>{work ? work.data.name : 'FURNITURE LAB'}</span>
        </div>
        {status && (
          <button type="button" class={`lab-status st-${status.tone}`} data-tip="檢查" onClick={async () => work && setIssues((await validateWork(work)).issues)}>
            <Icon path={status.icon} size={18} />
            <span>{status.text}</span>
          </button>
        )}
        <span class="grow" />
        <IconButton icon={I.mdiRobotOutline} label="AI 委託單" onClick={() => setBriefOpen(true)} />
        {work && (
          <>
            <IconButton icon={I.mdiContentSaveOutline} label="儲存草稿 (Ctrl+S)" onClick={saveNow} disabled={work.saved && work.isDraft} />
            <IconButton icon={I.mdiContentCopy} label="複製為新家具" onClick={duplicate} />
            {work.kind === 'furniture' && <IconButton icon={I.mdiTestTube} label="在測試室試用" onClick={() => def && void LabHooks.testRoom(studio, def, work, close)} />}
            {work.isDraft && <IconButton icon={I.mdiDeleteOutline} label={work.publishedId ? '捨棄修改' : '刪除草稿'} tone="danger" onClick={removeDraft} />}
            {work.publishedId && !work.isDraft && (
              (work.data as { archived?: boolean }).archived
                ? <IconButton icon={I.mdiArchiveArrowUpOutline} label="取消封存" onClick={() => archive(false)} />
                : <IconButton icon={I.mdiArchiveOutline} label="封存（從收藏欄隱藏）" onClick={() => archive(true)} />
            )}
            <LabHooks.ExportButton studio={studio} work={work} />
            <button type="button" class="tbtn tone-accent lab-publish" disabled={busy || (work.saved && !work.isDraft && !!work.publishedId)} onClick={publish}>
              <Icon path={I.mdiPublish} size={20} />
              <span>發布</span>
            </button>
          </>
        )}
      </header>

      <aside class="lab-lib">
        <div class="lab-lib-top">
          <NewMenu onPick={create} />
          <LabHooks.ImportButton studio={studio} onDone={async (w) => { await refresh(); if (w) await open(w); }} />
          <div class="search-box lab-search">
            <Icon path={I.mdiMagnify} size={18} />
            <input class="text-input" value={query} aria-label="搜尋" placeholder="搜尋" onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
          </div>
        </div>
        <div class="lab-filters" role="tablist">
          {([['all', '全部'], ['draft', '草稿'], ['published', '已發布'], ['archived', '封存']] as Array<[Filter, string]>).map(([id, t]) => (
            <button type="button" role="tab" aria-selected={filter === id} class={`chip ${filter === id ? 'is-on' : ''}`} onClick={() => setFilter(id)}>{t}</button>
          ))}
        </div>
        <div class="lab-list">
          {items.map((it) => {
            const data = it.kind === 'draft' ? it.rec.data : it.kind === 'published' ? it.def : it.mat;
            const id = it.kind === 'draft' ? it.rec.id : data.id;
            const on = !!work && (work.draftId === id || (work.publishedId === data.id && it.kind !== 'draft' && !work.isDraft));
            return (
              <LibRow
                key={id}
                data={data}
                draft={it.kind === 'draft'}
                active={on}
                onClick={() => void open(it.kind === 'draft' ? workFromDraft(it.rec) : workFromPublished(data))}
              />
            );
          })}
          {!items.length && <div class="lab-empty"><Icon path={I.mdiHammerWrench} size={40} /></div>}
        </div>
      </aside>

      <main class="lab-main">
        {def ? (
          <PreviewArea
            studio={studio}
            def={def}
            rot={rot}
            setRot={setRot}
            variant={variant}
            view={view}
            setView={setViewOpts}
            tests={tests}
            setTests={setTests}
            activeSurface={activeSurface}
            setActiveSurface={setActiveSurface}
            activeVolume={tab === 'collision' ? activeVolume : undefined}
            editSurfaces={tab === 'surfaces'}
            updateDef={updateDef}
            onAnchor={(fn) => updateDef((d) => {
              const r = (d.placementType === 'wall' ? rot % 2 : rot) as Rotation;
              const v = viewsOf(d, variant)[r];
              if (!v || v.mirrorOf !== undefined) return d;
              return setView(d, r, fn(v), variant);
            })}
            onPick={() => pickFile(importInto)}
            busy={busy}
          />
        ) : mat ? (
          <LabHooks.MaterialPreview studio={studio} mat={mat} onPick={() => pickFile(importInto)} />
        ) : (
          <div class="lab-welcome">
            <Icon path={I.mdiHammerWrench} size={56} />
            <div class="lab-welcome-grid">
              {PRESETS.map((p) => (
                <button type="button" class="lab-preset" onClick={() => create(p.id)}>
                  <Icon path={PRESET_ICONS[p.id]} size={30} />
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </main>

      {work && (
        <aside class="lab-side">
          <Panels
            studio={studio}
            work={work}
            tab={tab}
            setTab={setTab}
            rot={rot}
            setRot={setRot}
            variant={variant}
            setVariant={setVariant}
            update={update}
            updateDef={updateDef}
            onPick={() => pickFile(importInto)}
            busy={busy}
            setBusy={setBusy}
            tests={tests}
            setTests={setTests}
            activeSurface={activeSurface}
            setActiveSurface={setActiveSurface}
            activeVolume={activeVolume}
            setActiveVolume={setActiveVolume}
            view={view}
            setView={setViewOpts}
          />
          {issues && (
            <div class="lab-issues" role="status">
              <div class="lab-issues-head">
                <Icon path={issues.some((i) => i.level === 'error') ? I.mdiAlertCircleOutline : I.mdiCheckCircleOutline} size={18} />
                <span>{issues.length ? `${issues.filter((i) => i.level === 'error').length} 個錯誤、${issues.filter((i) => i.level === 'warn').length} 個提醒` : '沒有問題'}</span>
                <span class="grow" />
                <IconButton icon={I.mdiClose} label="關閉" size="sm" tone="ghost" onClick={() => setIssues(null)} />
              </div>
              <ul>{issues.map((i) => <li class={`is-${i.level}`}>{formatIssue(i)}</li>)}</ul>
            </div>
          )}
        </aside>
      )}
      {dragOver && <div class="lab-drop"><Icon path={I.mdiImagePlus} size={64} /></div>}
      {briefOpen && <BriefView studio={studio} def={def} onClose={() => setBriefOpen(false)} />}
    </div>
  );
}

export const PRESET_ICONS: Record<PresetId, string> = {
  ground: I.mdiSofaOutline, tabletop: I.mdiCup, wall: I.mdiImageFrame, rug: I.mdiRug, block: I.mdiCubeOutline,
  plate: I.mdiSquareOutline, deco: I.mdiStarOutline, floor: I.mdiFloorPlan, wallpaper: I.mdiWallpaper,
};

export function pickFile(cb: (f: File) => void, accept = 'image/png,image/webp,image/jpeg') {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.onchange = () => { const f = input.files?.[0]; if (f) cb(f); };
  input.click();
}

function NewMenu({ onPick }: { onPick: (p: PresetId) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLDivElement>(null);
  useDismiss(open, ref, () => setOpen(false), btn);
  return (
    <div class="pop-anchor" ref={btn}>
      <IconButton icon={I.mdiPlus} label="新增" tone="accent" onClick={() => setOpen(!open)} />
      {open && (
        <div class="popover lab-new-pop" ref={ref}>
          {PRESETS.map((p) => (
            <button type="button" class="lab-preset sm" onClick={() => { setOpen(false); onPick(p.id); }}>
              <Icon path={PRESET_ICONS[p.id]} size={24} />
              <span>{p.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function LibRow({ data, draft, active, onClick }: { data: FurnitureDefinition | CustomMaterial; draft: boolean; active: boolean; onClick: () => void }) {
  return (
    <button type="button" class={`lab-item ${active ? 'is-on' : ''}`} onClick={onClick} aria-pressed={active}>
      <span class="lab-item-thumb">{'custom' in data ? <LabHooks.MaterialThumb mat={data} /> : <DefThumb def={data} />}</span>
      <span class="lab-item-name">{data.name}</span>
      <Icon path={draft ? I.mdiPencilCircleOutline : (data as { archived?: boolean }).archived ? I.mdiArchiveOutline : I.mdiCheckCircleOutline} size={16} />
    </button>
  );
}

function DefThumb({ def }: { def: FurnitureDefinition }) {
  const src = useFurnitureThumb(def);
  return src ? <img src={src} alt="" draggable={false} /> : <Icon path={I.mdiImageOutline} size={22} />;
}

// ---------------------------------------------------------------- preview area
function PreviewArea({ studio, def, rot, setRot, variant, view, setView, tests, setTests, activeSurface, setActiveSurface, activeVolume, editSurfaces, updateDef, onAnchor, onPick, busy }: {
  studio: Studio; def: FurnitureDefinition; rot: Rotation; setRot: (r: Rotation) => void; variant?: string;
  view: ViewOpts; setView: (v: ViewOpts) => void;
  tests: PreviewOptions['tests']; setTests: (t: PreviewOptions['tests']) => void;
  activeSurface?: string; setActiveSurface: (id: string | undefined) => void; activeVolume?: number; editSurfaces: boolean;
  updateDef: (fn: (d: FurnitureDefinition) => FurnitureDefinition) => void;
  onAnchor: (fn: (v: ImageView) => ImageView) => void; onPick: () => void; busy: boolean;
}) {
  const [compare, setCompare] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pv = useRef<LabPreview>();
  const [refsOpen, setRefsOpen] = useState(false);
  const refsRef = useRef<HTMLDivElement>(null);
  const refsBtn = useRef<HTMLDivElement>(null);
  useDismiss(refsOpen, refsRef, () => setRefsOpen(false), refsBtn);

  useEffect(() => {
    const p = new LabPreview(canvasRef.current!, studio.catalog);
    pv.current = p;
    const ro = new ResizeObserver(() => p.request());
    ro.observe(canvasRef.current!);
    return () => { ro.disconnect(); p.dispose(); };
  }, []);
  const wall = def.placementType === 'wall';
  const r = (wall ? rot % 2 : rot) as Rotation;
  useEffect(() => { pv.current?.set({ ...view, def, rot: r, variant, tests, activeSurface, activeVolume }); }, [def, r, variant, view, tests, activeSurface, activeVolume]);
  useEffect(() => { pv.current?.fit(); }, [def.id, r, def.placementType]);

  const views = viewsOf(def, variant);
  const cur = views[r];
  const editable = def.art.kind === 'image' && !!cur && cur.mirrorOf === undefined;
  const missing = def.art.kind === 'image' && !cur;

  // ---- gestures
  const g = useRef<{
    mode: 'anchor' | 'scale' | 'image' | 'pan' | 'surface' | 'test'; id: number; last: { x: number; y: number };
    startScale?: number; startDist?: number;
    surface?: { id: string; z: number; rect: LocalRect; from: { x: number; y: number } }; test?: number;
  } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number } | null>(null);

  const down = (e: JSX.TargetedPointerEvent<HTMLCanvasElement>) => {
    const p = pv.current!;
    e.currentTarget.focus();
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) };
      g.current = null;
      return;
    }
    // surfaces tab: test objects and surfaces can be dragged on the preview
    if (editSurfaces && e.button === 0) {
      const ti = p.hitTest(e.clientX, e.clientY);
      if (ti !== undefined) { g.current = { mode: 'test', id: e.pointerId, last: { x: e.clientX, y: e.clientY }, test: ti }; return; }
      const sid = p.hitSurface(e.clientX, e.clientY);
      const sf = sid ? def.surfaces.find((s) => s.id === sid) : undefined;
      const from = sf && p.localAt(e.clientX, e.clientY, sf.z);
      if (sf && from) {
        setActiveSurface(sf.id);
        g.current = { mode: 'surface', id: e.pointerId, last: { x: e.clientX, y: e.clientY }, surface: { id: sf.id, z: sf.z, rect: sf.rect, from } };
        return;
      }
    }
    const hit = e.button === 0 ? p.hit(e.clientX, e.clientY) : undefined;
    const mode = hit && (editable || hit === 'anchor') && def.art.kind === 'image' && editable ? hit : 'pan';
    const w = p.toWorld(e.clientX, e.clientY);
    g.current = { mode, id: e.pointerId, last: { x: e.clientX, y: e.clientY } };
    if (mode === 'scale' && cur) {
      g.current.startScale = cur.scale;
      g.current.startDist = Math.max(4, Math.hypot(w.x - p.anchorWorld.x, w.y - p.anchorWorld.y));
    }
  };
  const move = (e: JSX.TargetedPointerEvent<HTMLCanvasElement>) => {
    const p = pv.current!;
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      p.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch.current.dist);
      pinch.current.dist = d;
      return;
    }
    const st = g.current;
    if (!st || st.id !== e.pointerId) {
      if (editSurfaces && (p.hitTest(e.clientX, e.clientY) !== undefined || p.hitSurface(e.clientX, e.clientY))) { e.currentTarget.style.cursor = 'move'; return; }
      const hit = p.hit(e.clientX, e.clientY);
      e.currentTarget.style.cursor = !editable ? 'grab' : hit === 'scale' ? 'nwse-resize' : hit === 'anchor' ? 'crosshair' : hit === 'image' ? 'move' : 'grab';
      return;
    }
    const dx = (e.clientX - st.last.x) / p.zoom, dy = (e.clientY - st.last.y) / p.zoom;
    st.last = { x: e.clientX, y: e.clientY };
    if (st.mode === 'pan') { p.centre = { x: p.centre.x - dx, y: p.centre.y - dy }; p.request(); return; }
    if (st.mode === 'surface' && st.surface) {
      const sfc = st.surface;
      const at = p.localAt(e.clientX, e.clientY, sfc.z);
      if (!at) return;
      const q = (v: number) => Math.round(v * 16) / 16;
      updateDef((d) => updateSurface(d, sfc.id, (s) => ({ ...s, rect: moveRect(d, sfc.rect, q(at.x - sfc.from.x), q(at.y - sfc.from.y)) })));
      return;
    }
    if (st.mode === 'test' && st.test !== undefined) {
      const t = tests[st.test];
      const sf = t && def.surfaces.find((s) => s.id === t.surfaceId);
      const td = t && studio.catalog.get(t.defId);
      const at = sf && p.localAt(e.clientX, e.clientY, sf.z);
      if (!t || !sf || !td || !at) return;
      const hw = Math.min(td.footprint.w / 2, (sf.rect.x1 - sf.rect.x0) / 2), hd = Math.min(td.footprint.d / 2, (sf.rect.y1 - sf.rect.y0) / 2);
      const x = Math.min(sf.rect.x1 - hw, Math.max(sf.rect.x0 + hw, at.x));
      const y = Math.min(sf.rect.y1 - hd, Math.max(sf.rect.y0 + hd, at.y));
      setTests(tests.map((u, k) => (k === st.test ? { ...u, x: round(x), y: round(y) } : u)));
      return;
    }
    if (!cur) return;
    if (st.mode === 'image') onAnchor((v) => ({ ...v, anchor: { x: round(v.anchor.x - dx / v.scale), y: round(v.anchor.y - dy / v.scale) } }));
    else if (st.mode === 'anchor') {
      onAnchor((v) => ({ ...v, anchor: { x: round(v.anchor.x + dx / v.scale), y: round(v.anchor.y + dy / v.scale) } }));
      p.centre = { x: p.centre.x - dx, y: p.centre.y - dy };
    } else if (st.mode === 'scale') {
      const w = p.toWorld(e.clientX, e.clientY);
      const dist = Math.max(4, Math.hypot(w.x - p.anchorWorld.x, w.y - p.anchorWorld.y));
      const s = Math.min(8, Math.max(0.02, Math.round(st.startScale! * (dist / st.startDist!) * 1000) / 1000));
      onAnchor((v) => ({ ...v, scale: s }));
    }
  };
  const up = (e: JSX.TargetedPointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (g.current?.id === e.pointerId) g.current = null;
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    pv.current!.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015));
  };
  const key = (e: KeyboardEvent) => {
    if (!editable) return;
    const step = e.shiftKey ? 10 : 1;
    const d = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (!d) return;
    e.preventDefault();
    // arrow keys move the picture (one image px per press)
    onAnchor((v) => ({ ...v, anchor: { x: round(v.anchor.x + d[0]), y: round(v.anchor.y + d[1]) } }));
  };

  const toggle = (k: 'grid' | 'footprint' | 'collision' | 'anchor' | 'surfaces' | 'heightBox') => setView({ ...view, [k]: !view[k] });
  const rotations = (wall ? [0, 1] : [0, 1, 2, 3]) as Rotation[];

  return (
    <div class={`lab-preview bg-${view.background}`}>
      <canvas
        ref={canvasRef}
        class="lab-canvas"
        tabIndex={0}
        aria-label="預覽：拖曳圖片對齊、拖曳十字移動錨點、拖曳右下圓點縮放、方向鍵微調"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onWheel={wheel}
        onKeyDown={key}
        onContextMenu={(e) => e.preventDefault()}
      />
      {compare && <RotationCompare studio={studio} def={def} variant={variant} view={view} cur={r} onPick={(x) => setRot(x)} />}
      {missing && (
        <button type="button" class="lab-missing" onClick={onPick} disabled={busy}>
          <Icon path={I.mdiImagePlus} size={40} />
        </button>
      )}
      <div class="lab-ptools top">
        <Segmented
          label="方向"
          value={r}
          onChange={(v) => setRot(v)}
          options={rotations.map((x) => ({ value: x, text: String(x), label: `方向 ${x}${def.availableRotations.includes(x) ? '' : '（未提供）'}` }))}
        />
      </div>
      <div class="lab-ptools bottom">
        <IconButton size="sm" icon={view.grid ? I.mdiGrid : I.mdiGridOff} label="格線" active={view.grid} onClick={() => toggle('grid')} />
        <IconButton size="sm" icon={I.mdiFloorPlan} label="占地" active={view.footprint} onClick={() => toggle('footprint')} />
        <IconButton size="sm" icon={I.mdiCubeOutline} label="碰撞體積" active={view.collision} onClick={() => toggle('collision')} />
        <IconButton size="sm" icon={I.mdiRuler} label="高度框" active={view.heightBox} onClick={() => toggle('heightBox')} />
        <IconButton size="sm" icon={I.mdiLayersTripleOutline} label="承載面" active={view.surfaces} onClick={() => toggle('surfaces')} />
        <IconButton size="sm" icon={I.mdiCrosshairs} label="錨點" active={view.anchor} onClick={() => toggle('anchor')} />
        <IconButton size="sm" icon={I.mdiViewColumnOutline} label="並排比較所有方向" active={compare} onClick={() => setCompare(!compare)} />
        <span class="bar-sep" />
        <div class="pop-anchor" ref={refsBtn}>
          <IconButton size="sm" icon={I.mdiHumanMaleHeight} label="比例參考物" active={refsOpen || view.refs.length > 0} onClick={() => setRefsOpen(!refsOpen)} />
          {refsOpen && (
            <div class="popover pop-up lab-refs" ref={refsRef}>
              {REFS.map((x) => (
                <button type="button" class={`chip ${view.refs.includes(x.id) ? 'is-on' : ''}`} aria-pressed={view.refs.includes(x.id)}
                  onClick={() => setView({ ...view, refs: view.refs.includes(x.id) ? view.refs.filter((y) => y !== x.id) : [...view.refs, x.id as RefId] })}>
                  {x.name}
                </button>
              ))}
            </div>
          )}
        </div>
        <Segmented
          label="背景"
          value={view.background}
          onChange={(b) => setView({ ...view, background: b })}
          options={[
            { value: 'check', icon: I.mdiCheckerboard, label: '透明棋盤格' },
            { value: 'plain', icon: I.mdiSquareOutline, label: '純色' },
            { value: 'room', icon: I.mdiHomeOutline, label: '房間地板與牆面' },
          ]}
        />
        <span class="bar-sep" />
        <IconButton size="sm" icon={I.mdiMagnifyPlusOutline} label="放大" onClick={() => { const c = canvasRef.current!.getBoundingClientRect(); pv.current!.zoomAt(c.left + c.width / 2, c.top + c.height / 2, 1.25); }} />
        <IconButton size="sm" icon={I.mdiMagnifyMinusOutline} label="縮小" onClick={() => { const c = canvasRef.current!.getBoundingClientRect(); pv.current!.zoomAt(c.left + c.width / 2, c.top + c.height / 2, 0.8); }} />
        <IconButton size="sm" icon={I.mdiFitToScreenOutline} label="置中" onClick={() => pv.current!.fit()} />
      </div>
    </div>
  );
}
export type ViewOpts = Omit<PreviewOptions, 'def' | 'rot' | 'variant' | 'tests' | 'activeSurface'>;

const round = (v: number) => Math.round(v * 100) / 100;
