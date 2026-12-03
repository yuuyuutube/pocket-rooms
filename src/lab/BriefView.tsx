/**
 * FURNITURE GENERATION BRIEF (STAGE 3.4): a full screen sheet over the lab. Form on one side,
 * the generated prompts / reference images / JSON template on the other. Everything is local:
 * copy, or download as Markdown, PNG, JSON or one ZIP. No external AI service is called.
 */
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Studio } from '../studio/studio';
import type { CategoryId, FurnitureDefinition, Rotation } from '../model/types';
import { Icon, IconButton, Segmented } from '../ui/components/controls';
import { toast } from '../ui/components/overlays';
import { useFurnitureThumb, imageThumb, furnitureThumb } from '../ui/thumbs';
import { downloadBlob } from '../render/photo';
import * as I from '@mdi/js';
import { ColorField, Group, NumField, Picker, Row, TextField, Chip } from './fields';
import { CATEGORY_NAMES } from './draft';
import {
  agentPrompt, briefFromDefinition, briefMarkdown, canvases, imagePrompt, newBrief, packTemplate, referenceSpec, slugify,
  type Brief, type BriefContext, type BriefPlacement,
} from './brief';
import { referenceImage } from './reference';
import { zipStore, type ZipEntry } from './zip';

type Out = 'image' | 'agent' | 'refs' | 'json';

const PLACEMENTS: Array<{ value: BriefPlacement; icon: string; label: string }> = [
  { value: 'floor', icon: I.mdiSofaOutline, label: '地面' },
  { value: 'tabletop', icon: I.mdiCup, label: '桌面小物' },
  { value: 'wall', icon: I.mdiImageFrame, label: '壁掛' },
  { value: 'rug', icon: I.mdiRug, label: '地毯' },
  { value: 'spatial', icon: I.mdiStarOutline, label: '懸空裝飾' },
];
const ROT_ICONS = [I.mdiArrowBottomLeft, I.mdiArrowBottomRight, I.mdiArrowTopLeft, I.mdiArrowTopRight];
const ROT_NAMES = ['正面朝左下', '正面朝右下', '背面朝左上', '背面朝右上'];

/** SVG string -> PNG blob (browser canvas). */
export async function svgToPng(svg: string, width: number, height: number): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise<void>((ok, fail) => { img.onload = () => ok(); img.onerror = () => fail(new Error('svg')); img.src = url; });
    const c = document.createElement('canvas');
    c.width = width; c.height = height;
    c.getContext('2d')!.drawImage(img, 0, 0, width, height);
    return await new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('png'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function loadImage(src: string) {
  const img = new Image();
  await new Promise<void>((ok, fail) => { img.onload = () => ok(); img.onerror = () => fail(new Error('img')); img.src = src; });
  return img;
}

/** Style reference board: the chosen furniture side by side (rotation 0), names underneath. */
export async function styleBoard(defs: FurnitureDefinition[]): Promise<Blob | null> {
  if (!defs.length) return null;
  const cell = 220, pad = 16, cols = Math.min(3, defs.length), rows = Math.ceil(defs.length / cols);
  const c = document.createElement('canvas');
  c.width = cols * cell + pad * 2; c.height = rows * (cell + 30) + pad * 2;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i];
    const x = pad + (i % cols) * cell, y = pad + Math.floor(i / cols) * (cell + 30);
    const src = d.art.kind === 'image' ? await imageThumb(d) : furnitureThumb(d);
    if (src) {
      try {
        const img = await loadImage(src);
        const s = Math.min((cell - 20) / img.naturalWidth, (cell - 20) / img.naturalHeight, 2);
        const w = img.naturalWidth * s, h = img.naturalHeight * s;
        ctx.drawImage(img, x + (cell - w) / 2, y + (cell - h) / 2, w, h);
      } catch { /* skipped */ }
    }
    ctx.fillStyle = '#6b5b6e';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(d.name, x + cell / 2, y + cell + 18, cell - 8);
  }
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}

/** Every file of the brief: Markdown, prompts, JSON template, reference PNGs, style board. */
export async function briefFiles(b: Brief, ctx: BriefContext, styleDefs: FurnitureDefinition[]): Promise<ZipEntry[]> {
  const te = new TextEncoder();
  const files: ZipEntry[] = [
    { path: 'BRIEF.md', data: te.encode(briefMarkdown(b, ctx)) },
    { path: 'prompt-image.txt', data: te.encode(imagePrompt(b, ctx)) },
    { path: 'prompt-agent.md', data: te.encode(agentPrompt(b, ctx)) },
    { path: 'furniture.json', data: te.encode(JSON.stringify(packTemplate(b), null, 2)) },
  ];
  for (const c of canvases(b)) {
    const guide = referenceImage(referenceSpec(b, { scaleRefs: true }), c.rot);
    const tpl = referenceImage(referenceSpec(b, { template: true }), c.rot);
    files.push({ path: `reference/${b.slug}-r${c.rot}.png`, data: new Uint8Array(await (await svgToPng(guide.svg, guide.width, guide.height)).arrayBuffer()) });
    files.push({ path: `reference/${b.slug}-r${c.rot}-template.png`, data: new Uint8Array(await (await svgToPng(tpl.svg, tpl.width, tpl.height)).arrayBuffer()) });
  }
  const board = await styleBoard(styleDefs);
  if (board) files.push({ path: 'reference/style-board.png', data: new Uint8Array(await board.arrayBuffer()) });
  return files;
}

export function BriefView({ studio, def, onClose }: { studio: Studio; def?: FurnitureDefinition; onClose: () => void }) {
  const catalog = studio.catalog;
  const [b, setB] = useState<Brief>(() => (def ? briefFromDefinition(def) : newBrief()));
  const [out, setOut] = useState<Out>('image');
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Brief>) => setB((x) => ({ ...x, ...patch }));

  const all = useMemo(() => catalog.list().filter((d) => !d.archived && d.id !== def?.id), [catalog]);
  const styleDefs = b.styleRefs.map((id) => catalog.get(id)).filter((d): d is FurnitureDefinition => !!d);
  const scaleDef = b.scaleRef ? catalog.get(b.scaleRef) : undefined;
  const ctx: BriefContext = { styleNames: styleDefs.map((d) => d.name), scaleName: scaleDef?.name };

  const text = out === 'image' ? imagePrompt(b, ctx) : out === 'agent' ? agentPrompt(b, ctx) : out === 'json' ? JSON.stringify(packTemplate(b), null, 2) : '';

  const copy = async (t: string) => {
    try { await navigator.clipboard.writeText(t); toast('已複製'); } catch { toast('無法存取剪貼簿'); }
  };
  const base = b.slug || 'furniture';
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { console.error(e); toast('匯出失敗'); } finally { setBusy(false); }
  };
  const dlText = (t: string, name: string, type: string) => downloadBlob(new Blob([t], { type }), name);
  const dlZip = () => run(async () => {
    const files = await briefFiles(b, ctx, [...styleDefs, ...(scaleDef && !styleDefs.includes(scaleDef) ? [scaleDef] : [])]);
    downloadBlob(new Blob([zipStore(files) as BlobPart], { type: 'application/zip' }), `${base}-brief.zip`);
  });

  const placementChange = (p: BriefPlacement) => {
    const patch: Partial<Brief> = { placement: p };
    if (p === 'wall') { patch.footprint = { w: b.footprint.w, d: 0.125 }; patch.rotations = b.rotations.filter((r) => r < 2); patch.category = 'wall'; }
    if (p === 'rug') { patch.height = 0.03; patch.surfaces = []; patch.category = 'rug'; }
    if (p === 'tabletop') { patch.footprint = { w: Math.min(b.footprint.w, 0.5), d: Math.min(b.footprint.d, 0.5) }; patch.height = Math.min(b.height, 0.6); patch.category = 'small'; }
    set(patch);
  };
  const maxRot = b.placement === 'wall' ? 2 : 4;

  return (
    <div class="brief" role="dialog" aria-label="AI 委託單">
      <header class="lab-head">
        <IconButton icon={I.mdiArrowLeft} label="回到工坊" onClick={onClose} />
        <div class="lab-title">
          <Icon path={I.mdiRobotOutline} size={22} />
          <span>{b.name || 'BRIEF'}</span>
        </div>
        <span class="grow" />
        <IconButton icon={I.mdiLanguageMarkdownOutline} label="下載 Markdown" onClick={() => dlText(briefMarkdown(b, ctx), `${base}-brief.md`, 'text/markdown')} />
        <IconButton icon={I.mdiCodeJson} label="下載 JSON 範本" onClick={() => dlText(JSON.stringify(packTemplate(b), null, 2), 'furniture.json', 'application/json')} />
        <button type="button" class="tbtn tone-accent lab-publish" disabled={busy} onClick={dlZip}>
          <Icon path={I.mdiFolderZipOutline} size={20} />
          <span>ZIP</span>
        </button>
      </header>

      <div class="brief-body">
        <section class="brief-form lab-panel-body">
          <Group title="家具" icon={I.mdiTagOutline}>
            <TextField label="名稱" value={b.name} max={40} onChange={(v) => setB((x) => ({ ...x, name: v, slug: x.slug === (slugify(x.name) || 'new-furniture') || !x.slug ? (slugify(v) || x.slug) : x.slug }))} />
            <TextField label="檔名代號（英數與連字號）" placeholder="file-slug" value={b.slug} max={40} onChange={(v) => set({ slug: slugify(v) || 'furniture' })} />
            <TextField label="外觀描述" value={b.description} max={300} multiline onChange={(v) => set({ description: v })} />
            <Row>
              <Picker label="分類" value={b.category} icon={I.mdiShape} options={(Object.keys(CATEGORY_NAMES) as CategoryId[]).map((c) => ({ value: c, text: CATEGORY_NAMES[c] }))} onChange={(v) => set({ category: v })} />
              <TextField label="系列" value={b.series} max={30} onChange={(v) => set({ series: v })} />
            </Row>
          </Group>
          <Group title="顏色與材質" icon={I.mdiPaletteOutline}>
            <Row>
              <ColorField label="主色" value={b.primary} onChange={(v) => set({ primary: v })} />
              <ColorField label="次色" value={b.secondary} onChange={(v) => set({ secondary: v })} />
            </Row>
            <TextField label="材質" placeholder="材質（木頭、布料、玻璃…）" value={b.materials} max={120} onChange={(v) => set({ materials: v })} />
          </Group>
          <Group title="擺放與尺寸" icon={I.mdiCubeOutline}>
            <Segmented label="擺放" value={b.placement} options={PLACEMENTS} onChange={placementChange} />
            <div class="lab-grid3">
              <NumField label="寬" icon={I.mdiArrowLeftRight} value={b.footprint.w} step={0.125} min={0.125} max={8} onChange={(v) => set({ footprint: { ...b.footprint, w: v } })} />
              <NumField label="深" icon={I.mdiArrowUpDown} value={b.footprint.d} step={0.125} min={0.125} max={8} onChange={(v) => set({ footprint: { ...b.footprint, d: v } })} />
              <NumField label="高" icon={I.mdiArrowExpandVertical} value={b.height} step={0.125} min={0.03} max={12} onChange={(v) => set({ height: v, surfaces: b.surfaces.map((s) => ({ ...s, z: Math.min(s.z, v) })) })} />
            </div>
            <div class="lab-tags" role="group" aria-label="方向">
              {ROT_NAMES.slice(0, maxRot).map((n, r) => (
                <Chip on={b.rotations.includes(r as Rotation)} icon={ROT_ICONS[r]} label={n}
                  onClick={() => set({ rotations: b.rotations.includes(r as Rotation) ? b.rotations.filter((x) => x !== r) : [...b.rotations, r as Rotation].sort() })} />
              ))}
            </div>
          </Group>
          {b.placement !== 'rug' && (
            <Group title="承載面" icon={I.mdiLayersTripleOutline}>
              {b.surfaces.map((s, i) => (
                <div class="lab-list-row">
                  <TextField label="承載面名稱" value={s.name} max={30} onChange={(v) => set({ surfaces: b.surfaces.map((x, j) => (j === i ? { ...x, name: v } : x)) })} />
                  <NumField label="高度" icon={I.mdiFormatVerticalAlignTop} value={s.z} step={0.125} min={0} max={b.height} onChange={(v) => set({ surfaces: b.surfaces.map((x, j) => (j === i ? { ...x, z: v } : x)) })} />
                  <IconButton icon={I.mdiDeleteOutline} label="刪除" size="sm" onClick={() => set({ surfaces: b.surfaces.filter((_, j) => j !== i) })} />
                </div>
              ))}
              <IconButton icon={I.mdiPlus} label="新增承載面" size="sm" onClick={() => set({ surfaces: [...b.surfaces, { name: b.surfaces.length ? `第 ${b.surfaces.length + 1} 層` : '頂面', z: b.height }] })} />
            </Group>
          )}
          <Group title="配色變體" icon={I.mdiPaletteSwatchOutline}>
            {b.variants.map((v, i) => (
              <div class="lab-list-row">
                <TextField label="變體名稱" value={v.name} max={30} onChange={(t) => set({ variants: b.variants.map((x, j) => (j === i ? { ...x, name: t } : x)) })} />
                <ColorField label="代表色" value={v.color} onChange={(c) => set({ variants: b.variants.map((x, j) => (j === i ? { ...x, color: c } : x)) })} />
                <IconButton icon={I.mdiDeleteOutline} label="刪除" size="sm" onClick={() => set({ variants: b.variants.filter((_, j) => j !== i) })} />
              </div>
            ))}
            <IconButton icon={I.mdiPlus} label="新增變體" size="sm" onClick={() => set({ variants: [...b.variants, { name: b.variants.length ? `配色 ${b.variants.length + 1}` : '預設', color: b.variants.length ? b.secondary : b.primary }] })} />
          </Group>
          <Group title="參考家具" icon={I.mdiImageMultipleOutline}>
            <RefPicker defs={all} value={b.styleRefs} scale={b.scaleRef}
              onToggle={(id) => setB((x) => ({ ...x, styleRefs: x.styleRefs.includes(id) ? x.styleRefs.filter((y) => y !== id) : [...x.styleRefs, id].slice(-6) }))}
              onScale={(id) => setB((x) => ({ ...x, scaleRef: x.scaleRef === id ? undefined : id }))} />
          </Group>
          <Group title="其他要求" icon={I.mdiNoteTextOutline}>
            <TextField label="其他要求" value={b.notes} max={400} multiline onChange={(v) => set({ notes: v })} />
          </Group>
        </section>

        <section class="brief-out">
          <div class="brief-out-bar">
            <Segmented label="輸出" value={out} onChange={setOut} options={[
              { value: 'image', icon: I.mdiImageEditOutline, label: '圖片生成 AI Prompt' },
              { value: 'agent', icon: I.mdiRobotOutline, label: 'AI Coding Agent Prompt' },
              { value: 'refs', icon: I.mdiGrid, label: '參考圖' },
              { value: 'json', icon: I.mdiCodeJson, label: 'JSON 範本' },
            ]} />
            <span class="grow" />
            {out !== 'refs' && <IconButton icon={I.mdiContentCopy} label="複製" onClick={() => copy(text)} />}
          </div>
          {out === 'refs'
            ? <RefImages b={b} styleDefs={styleDefs} busy={busy} run={run} />
            : <pre class="brief-text" tabIndex={0}>{text}</pre>}
        </section>
      </div>
    </div>
  );
}

function RefPicker({ defs, value, scale, onToggle, onScale }: {
  defs: FurnitureDefinition[]; value: string[]; scale?: string; onToggle: (id: string) => void; onScale: (id: string) => void;
}) {
  const [q, setQ] = useState('');
  const list = defs.filter((d) => !q || d.name.toLowerCase().includes(q.toLowerCase())).slice(0, 60);
  return (
    <>
      <div class="search-box lab-search">
        <Icon path={I.mdiMagnify} size={18} />
        <input class="text-input" value={q} aria-label="搜尋" placeholder="搜尋" onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      </div>
      <div class="brief-refs">
        {list.map((d) => {
          const on = value.includes(d.id);
          return (
            <div class={`brief-ref ${on ? 'is-on' : ''} ${scale === d.id ? 'is-scale' : ''}`}>
              <button type="button" class="brief-ref-thumb" aria-pressed={on} aria-label={d.name} data-tip={d.name}
                onClick={() => onToggle(d.id)}>
                <RefThumb def={d} />
              </button>
              <button type="button" class="brief-ref-scale" aria-pressed={scale === d.id} aria-label="比例參考" data-tip="比例參考"
                onClick={() => onScale(d.id)}>
                <Icon path={I.mdiHumanMaleHeight} size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}

function RefThumb({ def }: { def: FurnitureDefinition }) {
  const url = useFurnitureThumb(def);
  return url ? <img src={url} alt="" draggable={false} /> : <Icon path={I.mdiCubeOutline} size={22} />;
}

/** Per-rotation reference image + transparent template, and the style board. */
function RefImages({ b, styleDefs, busy, run }: { b: Brief; styleDefs: FurnitureDefinition[]; busy: boolean; run: (fn: () => Promise<void>) => Promise<void> }) {
  const cv = canvases(b);
  const imgs = cv.map((c) => ({
    rot: c.rot,
    guide: referenceImage(referenceSpec(b, { scaleRefs: true }), c.rot),
    tpl: referenceImage(referenceSpec(b, { template: true }), c.rot),
  }));
  const [board, setBoard] = useState<string | null>(null);
  const key = styleDefs.map((d) => `${d.id}@${d.updatedAt}`).join(',');
  useEffect(() => {
    let live = true, url: string | null = null;
    void styleBoard(styleDefs).then((blob) => {
      if (!live || !blob) { setBoard(null); return; }
      url = URL.createObjectURL(blob);
      setBoard(url);
    });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [key]);
  const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  const dl = (svg: string, w: number, h: number, name: string) => run(async () => downloadBlob(await svgToPng(svg, w, h), name));
  return (
    <div class="brief-imgs">
      {imgs.map((i) => (
        <figure class="brief-img">
          <div class="brief-img-row">
            <img src={svgUrl(i.guide.svg)} alt="" draggable={false} />
            <img class="is-template" src={svgUrl(i.tpl.svg)} alt="" draggable={false} />
          </div>
          <figcaption>
            <Icon path={ROT_ICONS[i.rot]} size={16} />
            <span class="brief-dim">{i.tpl.width}×{i.tpl.height} · ({i.tpl.anchor.x}, {i.tpl.anchor.y})</span>
            <span class="grow" />
            <IconButton icon={I.mdiDownload} label="下載說明圖" size="sm" disabled={busy} onClick={() => dl(i.guide.svg, i.guide.width, i.guide.height, `${b.slug}-r${i.rot}.png`)} />
            <IconButton icon={I.mdiCheckerboard} label="下載繪製模板（透明）" size="sm" disabled={busy} onClick={() => dl(i.tpl.svg, i.tpl.width, i.tpl.height, `${b.slug}-r${i.rot}-template.png`)} />
          </figcaption>
        </figure>
      ))}
      {board && (
        <figure class="brief-img">
          <div class="brief-img-row"><img src={board} alt="" draggable={false} /></div>
          <figcaption>
            <Icon path={I.mdiImageMultipleOutline} size={16} />
            <span class="grow" />
            <IconButton icon={I.mdiDownload} label="下載參考板" size="sm" onClick={() => run(async () => { const blob = await styleBoard(styleDefs); if (blob) downloadBlob(blob, 'style-board.png'); })} />
          </figcaption>
        </figure>
      )}
    </div>
  );
}
