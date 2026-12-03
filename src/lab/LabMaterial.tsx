/**
 * STAGE 3.3: floor and wallpaper workshop. A material keeps its original upload; the stored
 * image is derived from it (iso tiles are un-projected to the flat square the engine projects,
 * optional mirror makes any picture repeat seamlessly).
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import type { Studio } from '../studio/studio';
import type { CustomMaterial } from '../model/types';
import { Icon, IconButton, Segmented, Toggle } from '../ui/components/controls';
import { dialogs } from '../ui/components/overlays';
import * as I from '@mdi/js';
import { ColorField, Group, NumField, Picker, Row, TextField } from './fields';
import { assetUrl, getAsset } from '../data/assets';
import { originalPixels, storeProcessed, decode } from './imageIO';
import { averageColor, looksIsometric, mirrorTile, seamReport, SEAM_WARN, unprojectIso, type SeamReport } from './materialOps';
import { MaterialView, type Layout } from './materialPreview';
import type { PanelProps } from './LabPanels';

/** Rebuilds the stored image of a material from its original (mode / mirror changes). */
export async function processMaterial(m: CustomMaterial): Promise<CustomMaterial> {
  const original = m.source?.original ?? m.assetId;
  if (!original) return m;
  let img = await originalPixels(original);
  if (m.mode === 'iso') img = unprojectIso(img);
  if (m.mirror) img = mirrorTile(img);
  const assetId = m.mode === 'flat' && !m.mirror ? original : await storeProcessed(img);
  return { ...m, assetId, swatch: averageColor(img) };
}

/** New upload into a material: keeps the original, guesses flat / iso, sets the swatch. */
export async function materialFromUpload(m: CustomMaterial, info: { assetId: string; w: number; h: number }): Promise<CustomMaterial> {
  const orig = await originalPixels(info.assetId);
  const mode = m.kind === 'floor' && looksIsometric(orig) ? 'iso' : m.mode === 'iso' && m.kind === 'floor' ? 'iso' : 'flat';
  return processMaterial({ ...m, mode, mirror: undefined, source: { original: info.assetId, w: info.w, h: info.h }, assetId: info.assetId });
}

// ---------------------------------------------------------------- preview
const bitmaps = new Map<string, Promise<ImageBitmap>>();
function bitmap(assetId: string) {
  let p = bitmaps.get(assetId);
  if (!p) {
    p = getAsset(assetId).then((b) => { if (!b) throw new Error('missing'); return createImageBitmap(b); });
    bitmaps.set(assetId, p);
    p.catch(() => bitmaps.delete(assetId));
  }
  return p;
}

export function MaterialPreview({ studio, mat, onPick }: { studio: Studio; mat: CustomMaterial; onPick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const view = useRef<MaterialView>();
  const floor = mat.kind === 'floor';
  const [layout, setLayout] = useState<Layout>(floor ? '3' : 'room');
  const [seams, setSeams] = useState(true);
  const [img, setImg] = useState<ImageBitmap>();
  useEffect(() => { setLayout(floor ? '3' : 'room'); }, [mat.kind]);
  useEffect(() => {
    const v = new MaterialView(ref.current!, studio.catalog);
    view.current = v;
    const ro = new ResizeObserver(() => v.request());
    ro.observe(ref.current!);
    return () => { ro.disconnect(); v.dispose(); };
  }, []);
  useEffect(() => {
    let live = true;
    if (!mat.assetId) { setImg(undefined); return; }
    void bitmap(mat.assetId).then((b) => live && setImg(b)).catch(() => live && setImg(undefined));
    return () => { live = false; };
  }, [mat.assetId]);
  useEffect(() => { view.current?.set(mat, img, layout, seams); }, [mat, img, layout, seams]);

  // pan / pinch / wheel
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef(0);
  const down = (e: JSX.TargetedPointerEvent<HTMLCanvasElement>) => {
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    if (pts.current.size === 2) { const [a, b] = [...pts.current.values()]; pinch.current = Math.hypot(a.x - b.x, a.y - b.y); }
  };
  const move = (e: JSX.TargetedPointerEvent<HTMLCanvasElement>) => {
    const prev = pts.current.get(e.pointerId);
    if (!prev) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const v = view.current!;
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current) v.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch.current);
      pinch.current = d;
    } else v.pan(e.clientX - prev.x, e.clientY - prev.y);
  };
  const up = (e: JSX.TargetedPointerEvent<HTMLCanvasElement>) => { pts.current.delete(e.pointerId); if (pts.current.size < 2) pinch.current = 0; };

  return (
    <div class="lab-preview bg-plain">
      <canvas ref={ref} class="lab-canvas" aria-label="地板 / 壁紙預覽：拖曳平移、滾輪或雙指縮放"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onWheel={(e) => { e.preventDefault(); view.current!.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }} />
      {!mat.assetId && (
        <button type="button" class="lab-missing" onClick={onPick}>
          <Icon path={I.mdiImagePlus} size={40} />
        </button>
      )}
      <div class="lab-ptools top">
        <Segmented
          label="預覽範圍"
          value={layout}
          onChange={setLayout}
          options={floor ? [
            { value: '1', text: '1', label: '單格' },
            { value: '3', text: '3×3', label: '3×3 重複' },
            { value: '5', text: '5×5', label: '5×5 重複' },
            { value: 'room', icon: I.mdiHomeOutline, label: '房間與家具' },
          ] : [
            { value: 'left', icon: I.mdiArrowBottomLeft, label: '左牆' },
            { value: 'right', icon: I.mdiArrowBottomRight, label: '右牆' },
            { value: 'room', icon: I.mdiHomeOutline, label: '房間與家具' },
          ]}
        />
      </div>
      <div class="lab-ptools bottom">
        <IconButton size="sm" icon={I.mdiGrid} label="接縫線" active={seams} onClick={() => setSeams(!seams)} />
        <span class="bar-sep" />
        <IconButton size="sm" icon={I.mdiMagnifyPlusOutline} label="放大" onClick={() => { const c = ref.current!.getBoundingClientRect(); view.current!.zoomAt(c.left + c.width / 2, c.top + c.height / 2, 1.25); }} />
        <IconButton size="sm" icon={I.mdiMagnifyMinusOutline} label="縮小" onClick={() => { const c = ref.current!.getBoundingClientRect(); view.current!.zoomAt(c.left + c.width / 2, c.top + c.height / 2, 0.8); }} />
        <IconButton size="sm" icon={I.mdiFitToScreenOutline} label="置中" onClick={() => view.current!.fit()} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- thumbnail
export function MaterialThumb({ mat }: { mat: CustomMaterial }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let live = true;
    if (mat.assetId) void assetUrl(mat.assetId).then((u) => live && setSrc(u));
    return () => { live = false; };
  }, [mat.assetId]);
  return src ? <img src={src} alt="" draggable={false} class="lab-mat-thumb" /> : <Icon path={mat.kind === 'floor' ? I.mdiFloorPlan : I.mdiWallpaper} size={22} />;
}

// ---------------------------------------------------------------- panel
export function MaterialPanel({ studio, work, update, onPick, busy, setBusy }: PanelProps) {
  const m = work.data as CustomMaterial;
  const floor = m.kind === 'floor';
  const [seam, setSeam] = useState<SeamReport>();
  const [origUrl, setOrigUrl] = useState<string>();
  useEffect(() => {
    let live = true;
    setSeam(undefined);
    if (!m.assetId) return;
    void (async () => {
      const b = await getAsset(m.assetId);
      if (!b || !live) return;
      setSeam(seamReport(await decode(b)));
    })().catch(() => undefined);
    return () => { live = false; };
  }, [m.assetId]);
  useEffect(() => {
    let live = true;
    const o = m.source?.original;
    if (o) void assetUrl(o).then((u) => live && setOrigUrl(u));
    return () => { live = false; };
  }, [m.source?.original]);

  const set = (patch: Partial<CustomMaterial>) => update((d) => ({ ...(d as CustomMaterial), ...patch }));
  const reprocess = async (patch: Partial<CustomMaterial>) => {
    setBusy(true);
    try {
      const next = await processMaterial({ ...m, ...patch });
      update(() => ({ ...next, updatedAt: Date.now() }));
    } catch (e) {
      void dialogs.alert(e instanceof Error ? e.message : '處理失敗');
    } finally {
      setBusy(false);
    }
  };
  const cols = studio.catalog.collections.filter((c) => !c.builtIn);
  const series = [{ value: 'user', text: '我的家具', color: '#f2788f' }, ...cols.filter((c) => c.id !== 'user').map((c) => ({ value: c.id, text: c.name, color: c.color }))];
  const seamBad = seam && (seam.horizontal > SEAM_WARN || (seam.vertical > SEAM_WARN && !(m.kind === 'wallpaper' && m.fit === 'stretch')));

  return (
    <div class="lab-panels">
      <div class="lab-panel-body">
        <Group title="名稱" icon={I.mdiRenameOutline}>
          <TextField label="名稱" value={m.name} max={40} onChange={(v) => set({ name: v })} />
          <Row>
            <Picker label="系列" value={m.collectionId ?? 'user'} options={series} onChange={(c) => set({ collectionId: c })} />
            <ColorField label="代表色" value={m.swatch.slice(0, 7)} onChange={(c) => set({ swatch: c })} />
          </Row>
          <TextField label="標籤（以逗號分隔）" value={(m.tags ?? []).join(', ')} max={300} onChange={(v) => set({ tags: [...new Set(v.split(/[,，、]/).map((x) => x.trim()).filter(Boolean))].slice(0, 24) })} />
        </Group>
        <Group title="圖片" icon={I.mdiImageOutline}>
          <Row>
            <IconButton icon={I.mdiImagePlus} label="更換圖片" onClick={onPick} disabled={busy} />
            {origUrl && <img src={origUrl} alt="原始圖片" class="lab-mat-orig" draggable={false} />}
          </Row>
          {floor && (
            <Segmented label="圖片類型" value={m.mode} onChange={(mode) => void reprocess({ mode })}
              options={[
                { value: 'flat', icon: I.mdiSquareOutline, label: '平面紋理（系統投影成地板）' },
                { value: 'iso', icon: I.mdiRhombusOutline, label: '已投影的菱形地磚' },
              ]} />
          )}
          <Row>
            <Toggle on={!!m.mirror} icon={I.mdiFlipHorizontal} label="鏡射成無縫圖樣" onChange={(on) => void reprocess({ mirror: on || undefined })} />
          </Row>
        </Group>
        <Group title="比例與重複" icon={I.mdiResize}>
          <NumField label="一張圖覆蓋" value={m.repeat} step={0.25} min={0.25} max={8} suffix="格" onChange={(v) => set({ repeat: Math.round(v * 4) / 4 })} />
          {!floor && (
            <Segmented label="垂直方向" value={m.fit ?? 'repeat'} onChange={(fit) => set({ fit })}
              options={[
                { value: 'repeat', icon: I.mdiViewGridOutline, label: '上下重複' },
                { value: 'stretch', icon: I.mdiArrowExpandVertical, label: '一張圖延伸到整面牆高' },
              ]} />
          )}
        </Group>
        {seam && (
          <Group title="接縫檢查" icon={I.mdiBorderNoneVariant}>
            <dl class="lab-meta">
              <dt>左右</dt><dd>{Math.round(seam.horizontal)}</dd>
              {!(m.kind === 'wallpaper' && m.fit === 'stretch') && <><dt>上下</dt><dd>{Math.round(seam.vertical)}</dd></>}
              <dt>透明</dt><dd>{(seam.transparent * 100).toFixed(1)}%</dd>
            </dl>
            {seamBad && (
              <div class="lab-note"><Icon path={I.mdiAlertOutline} size={16} /><span>邊緣不連續，重複時會看到接縫</span>
                {!m.mirror && <button type="button" class="chip" onClick={() => void reprocess({ mirror: true })}>鏡射成無縫</button>}
              </div>
            )}
            {seam.transparent > 0.01 && (
              <div class="lab-note"><Icon path={I.mdiAlertOutline} size={16} /><span>{floor ? '有透明像素，地板會露出縫隙' : '有透明像素，牆面會露出縫隙'}</span></div>
            )}
          </Group>
        )}
      </div>
    </div>
  );
}
