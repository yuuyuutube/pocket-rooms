/** Lab property panels (right side). */
import { useEffect, useState } from 'preact/hooks';
import type { Studio } from '../studio/studio';
import type { CategoryId, CustomMaterial, FurnitureDefinition, ImageRecipe, ImageView, Rotation } from '../model/types';
import { Icon, IconButton, Segmented, Toggle } from '../ui/components/controls';
import { dialogs, toast } from '../ui/components/overlays';
import * as I from '@mdi/js';
import { Group, NumField, Picker, Row, TextField } from './fields';
import { CATEGORY_NAMES, defaultAlignment, partShape, setView, snapHeight, viewsOf } from './draft';
import { CATEGORIES } from '../model/furnitureSchema';
import { processView, type Work } from './labStore';
import { cornerColor, hasTransparency, opaqueBounds, processedSize, trimRecipe, type Rgba } from './imageOps';
import { decode, originalPixels } from './imageIO';
import { assetUrl, getAsset } from '../data/assets';
import { ENGINE } from '../engine/config';
import { newId } from '../model/room';
import type { PreviewOptions } from './preview';
import type { ViewOpts } from './LabApp';
import { ExtraPanels, EXTRA_TABS } from './LabPanels2';

export type PanelTab = 'basic' | 'image' | 'size' | 'collision' | 'placement' | 'surfaces' | 'variants' | 'advanced' | 'material';

export interface PanelProps {
  studio: Studio;
  work: Work;
  tab: PanelTab;
  setTab: (t: PanelTab) => void;
  rot: Rotation;
  setRot: (r: Rotation) => void;
  variant?: string;
  setVariant: (v: string | undefined) => void;
  update: (fn: (d: FurnitureDefinition | CustomMaterial) => FurnitureDefinition | CustomMaterial) => void;
  updateDef: (fn: (d: FurnitureDefinition) => FurnitureDefinition) => void;
  onPick: () => void;
  busy: boolean;
  setBusy: (b: boolean) => void;
  tests: PreviewOptions['tests'];
  setTests: (t: PreviewOptions['tests']) => void;
  activeSurface?: string;
  setActiveSurface: (id: string | undefined) => void;
  view: ViewOpts;
  setView: (v: ViewOpts) => void;
}

const TABS: Array<{ id: PanelTab; icon: string; label: string; when?: (d: FurnitureDefinition) => boolean }> = [
  { id: 'basic', icon: I.mdiTextBoxOutline, label: '基本資料' },
  { id: 'image', icon: I.mdiImageEditOutline, label: '圖片與方向', when: (d) => d.art.kind === 'image' },
  { id: 'size', icon: I.mdiRuler, label: '尺寸與對齊' },
];

export function Panels(p: PanelProps) {
  if (p.work.kind !== 'furniture') return <ExtraPanels {...p} />;
  const def = p.work.data as FurnitureDefinition;
  const tabs = [...TABS, ...EXTRA_TABS].filter((t) => !t.when || t.when(def));
  const tab = tabs.some((t) => t.id === p.tab) ? p.tab : 'basic';
  return (
    <div class="lab-panels">
      <div class="lab-tabs" role="tablist">
        {tabs.map((t) => (
          <button type="button" role="tab" aria-selected={tab === t.id} aria-label={t.label} data-tip={t.label} class={`inv-tab ${tab === t.id ? 'is-on' : ''}`} onClick={() => p.setTab(t.id)}>
            <Icon path={t.icon} size={20} />
          </button>
        ))}
      </div>
      <div class="lab-panel-body">
        {tab === 'basic' && <BasicPanel {...p} def={def} />}
        {tab === 'image' && <ImagePanel {...p} def={def} />}
        {tab === 'size' && <SizePanel {...p} def={def} />}
        {tab !== 'basic' && tab !== 'image' && tab !== 'size' && <ExtraPanels {...p} tab={tab} />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- basic
function BasicPanel({ studio, def, updateDef }: PanelProps & { def: FurnitureDefinition }) {
  const cols = studio.catalog.collections.filter((c) => !c.builtIn);
  const series = [{ value: 'user', text: '我的家具', color: '#f2788f' }, ...cols.filter((c) => c.id !== 'user').map((c) => ({ value: c.id, text: c.name, color: c.color }))];
  const newSeries = async () => {
    const name = await dialogs.prompt({ message: '新系列名稱', value: '', ok: '建立' });
    if (!name) return;
    const id = newId('series');
    const colors = ['#f2788f', '#6db9de', '#f5cc55', '#61bf9a', '#ab91d2', '#ef725d'];
    await studio.catalog.saveCollection({ id, name: name.slice(0, 30), color: colors[cols.length % colors.length], builtIn: false });
    updateDef((d) => ({ ...d, collectionId: id }));
  };
  return (
    <>
      <Group title="名稱" icon={I.mdiRenameOutline}>
        <TextField label="名稱" value={def.name} max={40} onChange={(v) => updateDef((d) => ({ ...d, name: v }))} />
      </Group>
      <Group title="分類與系列" icon={I.mdiShape}>
        <Row>
          <Picker label="分類" value={def.category} options={CATEGORIES.map((c) => ({ value: c, text: CATEGORY_NAMES[c] }))} onChange={(c: CategoryId) => updateDef((d) => ({ ...d, category: c }))} />
        </Row>
        <Row>
          <Picker label="系列" value={def.collectionId} options={series} onChange={(c) => updateDef((d) => ({ ...d, collectionId: c }))} />
          <IconButton icon={I.mdiPlus} label="新增系列" size="sm" onClick={newSeries} />
        </Row>
      </Group>
      <Group title="標籤" icon={I.mdiTagOutline}>
        <TextField label="標籤（以逗號分隔）" value={def.tags.join(', ')} max={300} onChange={(v) => updateDef((d) => ({ ...d, tags: [...new Set(v.split(/[,，、]/).map((x) => x.trim()).filter(Boolean))].slice(0, 24) }))} />
      </Group>
      <Group title="說明" icon={I.mdiTextBoxOutline}>
        <TextField label="說明" multiline max={300} value={def.description ?? ''} onChange={(v) => updateDef((d) => ({ ...d, description: v || undefined }))} />
      </Group>
      <Group title="製作者與來源" icon={I.mdiAccountOutline}>
        <TextField label="製作者" value={def.creator ?? ''} max={60} onChange={(v) => updateDef((d) => ({ ...d, creator: v || undefined }))} />
        <TextField label="來源（例如 AI 工具或參考）" value={def.source ?? ''} max={200} onChange={(v) => updateDef((d) => ({ ...d, source: v || undefined }))} />
      </Group>
    </>
  );
}

// ---------------------------------------------------------------- image + rotations
function ImagePanel({ def, rot, setRot, variant, updateDef, onPick, busy, setBusy }: PanelProps & { def: FurnitureDefinition }) {
  const wall = def.placementType === 'wall';
  const r = (wall ? rot % 2 : rot) as Rotation;
  const views = viewsOf(def, variant);
  const view = views[r];
  const [orig, setOrig] = useState<{ img: Rgba; size: number; type: string } | null>(null);
  const [compare, setCompare] = useState(false);
  const [origUrl, setOrigUrl] = useState<string>();
  const [procUrl, setProcUrl] = useState<string>();
  const src = view?.mirrorOf === undefined ? view?.source : undefined;
  const originalId = src?.original ?? (view?.mirrorOf === undefined ? view?.assetId : undefined);

  useEffect(() => {
    setOrig(null);
    if (!originalId) return;
    let live = true;
    void (async () => {
      const [img, blob] = await Promise.all([originalPixels(originalId), getAsset(originalId)]);
      if (live) setOrig({ img, size: blob?.size ?? 0, type: blob?.type ?? '' });
      const u = await assetUrl(originalId);
      if (live) setOrigUrl(u);
    })().catch(() => live && setOrig(null));
    return () => { live = false; };
  }, [originalId]);
  useEffect(() => {
    let live = true;
    if (view?.assetId) void assetUrl(view.assetId).then((u) => live && setProcUrl(u));
    return () => { live = false; };
  }, [view?.assetId]);

  const rotations = (wall ? [0, 1] : [0, 1, 2, 3]) as Rotation[];
  const mode = !view ? 'none' : view.mirrorOf !== undefined ? 'mirror' : 'image';
  const sources = rotations.filter((x) => x !== r && views[x] && views[x]!.mirrorOf === undefined);

  const setMode = async (m: 'none' | 'mirror' | 'image') => {
    if (m === mode) return;
    if (m === 'none') {
      if (view && !(await dialogs.confirm({ message: `方向 ${r} 改為不提供？這個方向的圖片設定會移除`, ok: '不提供', danger: true }))) return;
      updateDef((d) => setView(d, r, undefined, variant));
    } else if (m === 'mirror') {
      const base = sources[0];
      if (base === undefined) return toast('需要先有另一個方向的圖片才能鏡像');
      const b = views[base]!;
      updateDef((d) => setView(d, r, { mirrorOf: base, anchor: b.anchor, scale: b.scale }, variant));
    } else onPick();
  };

  const recipeOf = (): ImageRecipe | undefined => {
    if (!view || view.mirrorOf !== undefined || !orig) return undefined;
    return view.source ?? { original: view.assetId!, w: orig.img.w, h: orig.img.h };
  };
  const apply = async (next: ImageRecipe) => {
    if (!view) return;
    setBusy(true);
    try {
      const v = await processView({ ...view, source: view.source ?? recipeOf() }, next);
      updateDef((d) => setView(d, r, v, variant));
    } catch (e) {
      void dialogs.alert(e instanceof Error ? e.message : '處理失敗');
    } finally {
      setBusy(false);
    }
  };
  const recipe = recipeOf();
  const size = recipe ? processedSize(recipe) : undefined;
  const opaque = orig ? !hasTransparency(orig.img) : false;

  return (
    <>
      <Group title="方向" icon={I.mdiRotate3dVariant}>
        <Segmented label="方向" value={r} onChange={setRot} options={rotations.map((x) => ({ value: x, text: String(x), label: `方向 ${x}` }))} />
        <Segmented
          label="這個方向的素材"
          value={mode}
          onChange={(m) => void setMode(m)}
          options={[
            { value: 'image', icon: I.mdiImageOutline, label: '使用自己的圖片' },
            { value: 'mirror', icon: I.mdiFlipHorizontal, label: '鏡像另一個方向（光源會跟著左右相反）' },
            { value: 'none', icon: I.mdiImageOff, label: '不提供這個方向' },
          ]}
        />
        {mode === 'mirror' && view && (
          <Row>
            <Picker label="鏡像來源" value={String(view.mirrorOf)} options={sources.map((x) => ({ value: String(x), text: `方向 ${x}` }))}
              onChange={(v) => updateDef((d) => setView(d, r, { ...view, mirrorOf: Number(v) as Rotation }, variant))} />
          </Row>
        )}
        <div class="lab-rot-strip" aria-label="已提供的方向">
          {rotations.map((x) => (
            <span class={`lab-rot-pip ${views[x] ? (views[x]!.mirrorOf !== undefined ? 'is-mirror' : 'is-on') : ''}`} data-tip={`方向 ${x}：${views[x] ? (views[x]!.mirrorOf !== undefined ? `鏡像 ${views[x]!.mirrorOf}` : '圖片') : '不提供'}`}>{x}</span>
          ))}
        </div>
      </Group>

      {mode === 'image' && view && (
        <>
          <Group title="圖片" icon={I.mdiImageOutline}>
            <div class="lab-imginfo">
              {orig && <span>{orig.img.w}×{orig.img.h}px</span>}
              {orig && <span>{(orig.size / 1024).toFixed(orig.size > 102400 ? 0 : 1)}KB</span>}
              {orig && <span>{orig.type.replace('image/', '').toUpperCase()}</span>}
              {size && <span data-tip="處理後">→ {size.w}×{size.h}px</span>}
            </div>
            {opaque && !recipe?.key && (
              <div class="lab-note"><Icon path={I.mdiAlertOutline} size={16} /><span>圖片沒有透明背景</span>
                <button type="button" class="chip" onClick={() => recipe && orig && apply({ ...recipe, key: { color: cornerColor(orig.img), tolerance: 24 } })}>去除背景色</button>
              </div>
            )}
            <Row>
              <IconButton icon={I.mdiImagePlus} label="更換圖片" onClick={onPick} disabled={busy} />
              <IconButton icon={I.mdiArrowCollapseAll} label="自動裁切透明邊（錨點自動修正）" disabled={busy || !recipe} onClick={() => recipe && orig && apply(trimRecipe(orig.img, recipe, 4))} />
              <IconButton icon={I.mdiFlipHorizontal} label="左右翻轉" active={!!recipe?.flipX} disabled={busy || !recipe} onClick={() => recipe && apply({ ...recipe, flipX: !recipe.flipX })} />
              <IconButton icon={I.mdiCompare} label="比較處理前後" active={compare} onClick={() => setCompare(!compare)} />
              <IconButton icon={I.mdiRestore} label="重設圖片處理" disabled={busy || !recipe || (!recipe.crop && !recipe.pad && !recipe.flipX && !recipe.key)} onClick={() => recipe && apply({ original: recipe.original, w: recipe.w, h: recipe.h })} />
            </Row>
            {compare && (
              <div class="lab-compare">
                <figure><img src={origUrl} alt="原始圖片" draggable={false} /></figure>
                <figure><img src={procUrl} alt="處理後" draggable={false} /></figure>
              </div>
            )}
          </Group>
          {recipe && orig && (
            <>
              <Group title="裁切與留白" icon={I.mdiCrop}>
                <div class="lab-grid2">
                  {(['x', 'y', 'w', 'h'] as const).map((k) => (
                    <NumField label={{ x: '左', y: '上', w: '寬', h: '高' }[k]} value={(recipe.crop ?? { x: 0, y: 0, w: recipe.w, h: recipe.h })[k]} step={1}
                      min={k === 'w' || k === 'h' ? 1 : 0} max={k === 'x' || k === 'w' ? recipe.w : recipe.h}
                      onChange={(v) => apply({ ...recipe, crop: { ...(recipe.crop ?? { x: 0, y: 0, w: recipe.w, h: recipe.h }), [k]: Math.round(v) } })} />
                  ))}
                </div>
                <NumField label="留白" value={recipe.pad ?? 0} step={1} min={0} max={256} suffix="px" onChange={(v) => apply({ ...recipe, pad: Math.round(v) || undefined })} />
              </Group>
              <Group title="單色去背" icon={I.mdiFormatColorFill}>
                <Row>
                  <Toggle on={!!recipe.key} icon={I.mdiEyedropper} label="去除單一背景色" onChange={(on) => apply({ ...recipe, key: on ? { color: cornerColor(orig.img), tolerance: 24 } : undefined })} />
                  {recipe.key && (
                    <>
                      <input class="text-input lab-hex" aria-label="背景色" value={recipe.key.color} maxLength={7}
                        onChange={(e) => { const v = (e.target as HTMLInputElement).value.trim(); if (/^#[0-9a-f]{6}$/i.test(v)) void apply({ ...recipe, key: { ...recipe.key!, color: v } }); }} />
                      <span class="swatch sm" style={{ background: recipe.key.color }} />
                    </>
                  )}
                </Row>
                {recipe.key && <NumField label="容許值" value={recipe.key.tolerance} step={4} min={0} max={160} onChange={(v) => apply({ ...recipe, key: { ...recipe.key!, tolerance: Math.round(v) } })} />}
              </Group>
            </>
          )}
        </>
      )}
      {mode === 'none' && (
        <button type="button" class="lab-dropzone" onClick={onPick} disabled={busy}>
          <Icon path={I.mdiImagePlus} size={36} />
          <span>PNG / WebP · 拖曳、貼上或點選</span>
        </button>
      )}
    </>
  );
}

// ---------------------------------------------------------------- size + alignment
const HEIGHT_STEPS = ENGINE.zSnapOptions;

function SizePanel({ def, rot, variant, updateDef }: PanelProps & { def: FurnitureDefinition }) {
  const [hStep, setHStep] = useState<number>(0.125);
  const part = def.art.kind === 'part';
  const wall = def.placementType === 'wall';
  const r = (wall ? rot % 2 : rot) as Rotation;
  const view = viewsOf(def, variant)[r];
  const editable = def.art.kind === 'image' && view && view.mirrorOf === undefined;
  const setFoot = (w: number, d: number) => updateDef((x) => (part ? partShape(x, w, d, x.height) : { ...x, footprint: { w, d } }));
  const setHeight = (h: number) => updateDef((x) => (part ? partShape(x, x.footprint.w, x.footprint.d, h) : { ...x, height: h }));
  const fitView = async () => {
    if (!editable || !view.assetId) return;
    const blob = await getAsset(view.assetId);
    if (!blob) return;
    const img = await decode(blob);
    const b = opaqueBounds(img) ?? { x: 0, y: 0, w: img.w, h: img.h };
    const al = defaultAlignment(b, def, r);
    updateDef((d) => setView(d, r, { ...view, ...al } as ImageView, variant));
  };
  return (
    <>
      <Group title="占地" icon={I.mdiFloorPlan}>
        <div class="lab-grid2">
          <NumField label={wall ? '沿牆寬' : '寬 x'} value={def.footprint.w} step={part ? 0.5 : 0.125} min={0.125} max={12} suffix="格" onChange={(v) => setFoot(snapHeight(v), def.footprint.d)} />
          <NumField label={wall ? '厚度' : '深 y'} value={def.footprint.d} step={part ? 0.5 : 0.125} min={0.125} max={12} suffix="格" onChange={(v) => setFoot(def.footprint.w, snapHeight(v))} />
        </div>
      </Group>
      <Group title="高度" icon={I.mdiArrowUpDown}>
        <Segmented label="高度吸附" value={hStep} onChange={setHStep} options={HEIGHT_STEPS.map((s) => ({ value: s, text: s === 1 ? '1' : s === 0.5 ? '½' : s === 0.25 ? '¼' : '⅛', label: `以 ${s} 為單位` }))} />
        <NumField label="高度" value={def.height} step={hStep} min={hStep} max={ENGINE.maxBuildHeight} suffix="單位" onChange={(v) => setHeight(Math.max(hStep, snapHeight(v, hStep)))} />
        {part && <p class="lab-hint">積木與薄板：外觀、碰撞、頂面承載面一起跟著尺寸改變。</p>}
      </Group>
      {wall && (
        <Group title="牆面高度" icon={I.mdiWall}>
          <NumField label="預設離地" value={def.wallElevation ?? 1.25} step={0.125} min={0} max={6} suffix="單位" onChange={(v) => updateDef((d) => ({ ...d, wallElevation: snapHeight(v) }))} />
        </Group>
      )}
      {def.art.kind === 'image' && (
        <Group title={`圖片對齊（方向 ${r}）`} icon={I.mdiCrosshairs}>
          {editable ? (
            <>
              <NumField label="縮放" value={view.scale} step={0.01} min={0.02} max={8} suffix="×" onChange={(v) => updateDef((d) => setView(d, r, { ...view, scale: v }, variant))} />
              <div class="lab-grid2">
                <NumField label="錨點 x" value={view.anchor.x} step={1} min={-4096} max={8192} suffix="px" onChange={(v) => updateDef((d) => setView(d, r, { ...view, anchor: { ...view.anchor, x: v } }, variant))} />
                <NumField label="錨點 y" value={view.anchor.y} step={1} min={-4096} max={8192} suffix="px" onChange={(v) => updateDef((d) => setView(d, r, { ...view, anchor: { ...view.anchor, y: v } }, variant))} />
              </div>
              <Row>
                <button type="button" class="chip" onClick={fitView}><Icon path={I.mdiAutoFix} size={16} />一鍵預設對齊</button>
                <button type="button" class="chip" onClick={() => updateDef((d) => setView(d, r, { ...view, scale: 0.5 }, variant))}>2x 素材（0.5）</button>
                <button type="button" class="chip" onClick={() => updateDef((d) => setView(d, r, { ...view, scale: 1 }, variant))}>1x</button>
              </Row>
              <p class="lab-hint">在預覽拖曳圖片移動、拖曳紅色十字移動錨點、拖曳右下圓點等比例縮放；方向鍵微調 1px（Shift 10px）。</p>
            </>
          ) : (
            <p class="lab-hint">{view ? `這個方向鏡像方向 ${view.mirrorOf}，請在方向 ${view.mirrorOf} 調整` : '這個方向還沒有圖片'}</p>
          )}
        </Group>
      )}
    </>
  );
}
