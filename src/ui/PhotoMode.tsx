/**
 * PHOTO STUDIO (STAGE 4.5): every editing aid hidden, a frame over the room showing exactly
 * what the picture will contain, and one compact bar: style, canvas ratio, framing, scene,
 * text, resolution, album and the shutter. The room itself is never changed (walls hidden
 * for a photo are a view setting; the camera only frames).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useDismiss, useStudio, useViewport } from './hooks';
import { Icon, IconButton, Segmented, Swatches, TextButton, Toggle } from './components/controls';
import { toast } from './components/overlays';
import { canvasToBlob, downloadBlob, safeFileName } from '../render/photo';
import { putAsset } from '../data/assets';
import { kvGet, kvSet } from '../data/db';
import { photosRepo, PHOTO_MAX_BYTES } from '../data/photos';
import { defaultPhotoSettings, PHOTO_LIMITS, sanitizePhotoSettings, type PhotoSettings } from '../model/photo';
import { CUSTOM_EDGE, PHOTO_RATIOS, RESOLUTION_PRESETS, type Box, type PhotoRatioId, type PhotoStyle } from '../render/photoLayout';
import { planShot, photoLimits, shrink, takeShot, type ShotPlan } from './photos/shot';
import { PhotoAlbum } from './photos/PhotoAlbum';
import { ROOM_BACKGROUNDS } from './RoomPanel';
import { STYLE_META } from './photos/meta';
import * as I from './icons';

const STYLES = Object.keys(STYLE_META) as PhotoStyle[];
const BG = ['room', '#ffffff', ...ROOM_BACKGROUNDS.filter((c) => c !== '#f2f2f2'), '#1f1d26', 'transparent'];
const COVER_EDGE = 1200;
const THUMB_EDGE = 480;
const HEX = /^#?([0-9a-f]{6})$/i;

type Pop = 'style' | 'ratio' | 'scene' | 'text' | 'size' | null;

interface Shot { canvas: HTMLCanvasElement; blob: Blob; thumb: Blob; url: string; settings: PhotoSettings; name: string }

export function PhotoMode({ onCoverChanged }: { onCoverChanged: () => void }) {
  const [s, studio] = useStudio();
  useViewport();
  const [set0, setSettings] = useState<PhotoSettings>(defaultPhotoSettings);
  const [loaded, setLoaded] = useState(false);
  const [pop, setPop] = useState<Pop>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(false);
  const [shot, setShot] = useState<Shot | null>(null);
  const [album, setAlbum] = useState(false);
  const [barH, setBarH] = useState(64);
  const barRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  useDismiss(pop !== null, popRef, () => setPop(null), barRef);

  const room = s.room;
  const hasExterior = !!room.environmentSettings.exterior;
  const settings: PhotoSettings = { ...set0, walls: s.photoWalls, exterior: hasExterior && set0.exterior };

  // edit aids off while here; scenery as the photo setting says
  useEffect(() => {
    const exterior = studio.scene.exteriorVisible;
    const camera = studio.scene.getCamera();
    studio.scene.setEditAidsVisible(false);
    void kvGet<unknown>('photoPrefs', null).then((v) => {
      // framing starts automatic: an old custom range belongs to an old camera
      if (v) setSettings({ ...sanitizePhotoSettings(v), framing: 'auto' });
      setLoaded(true);
    });
    return () => {
      studio.scene.setEditAidsVisible(true);
      studio.scene.setExteriorVisible(exterior);
      // back to the editing camera (photo framing may zoom beyond the editor's range)
      studio.scene.setCamera(camera);
      studio.viewChanged();
    };
  }, []);
  useEffect(() => { studio.scene.setExteriorVisible(settings.exterior); }, [settings.exterior]);
  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => { const { camera: _c, ...keep } = set0; void kvSet('photoPrefs', keep); }, 300);
    return () => clearTimeout(t);
  }, [set0, loaded]);

  // the bar can wrap on narrow screens: the frame uses what is left
  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBarH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const patch = (p: Partial<PhotoSettings>) => setSettings((cur) => ({ ...cur, ...p }));
  const info = (p: Partial<PhotoSettings['info']>) => setSettings((cur) => ({ ...cur, info: { ...cur.info, ...p } }));

  const r = studio.scene.canvas.getBoundingClientRect();
  const safeB = 16 + barH + 14;
  const stage: Box = { x: r.left + 16, y: r.top + 16, w: r.width - 32, h: r.height - 16 - safeB };
  const plan = planShot(studio, settings, stage, photoLimits(studio));

  // auto framing: the camera follows the frame; moving the camera switches to own framing
  const applied = useRef<{ key: string; cam: { x: number; y: number; zoom: number } } | null>(null);
  useLayoutEffect(() => {
    if (!plan || settings.framing !== 'auto') { applied.current = null; return; }
    const key = [plan.frame.x, plan.frame.y, plan.frame.w, plan.frame.h, plan.photoClient.x, plan.photoClient.y, plan.photoClient.w].map((n) => Math.round(n)).join(',');
    if (applied.current?.key === key) return;
    studio.scene.showBox(plan.frame, plan.photoClient);
    applied.current = { key, cam: studio.scene.getCamera() };
    studio.viewChanged();
  });
  useEffect(() => {
    const a = applied.current;
    if (settings.framing !== 'auto' || !a) return;
    const c = studio.scene.getCamera();
    if (Math.abs(c.x - a.cam.x) > 0.5 || Math.abs(c.y - a.cam.y) > 0.5 || Math.abs(c.zoom / a.cam.zoom - 1) > 0.002) patch({ framing: 'view' });
  }, [s.viewTick]);

  const toggle = (p: Exclude<Pop, null>) => setPop((cur) => (cur === p ? null : p));

  const shoot = async () => {
    if (!plan || busy) return;
    if (!plan.check.ok) { setPop('size'); return; }
    setBusy(true);
    setFlash(true);
    setTimeout(() => setFlash(false), 260);
    const taken: PhotoSettings = { ...settings, camera: studio.camera() };
    let canvas: HTMLCanvasElement | undefined;
    try {
      canvas = await takeShot(studio, taken, plan);
      const blob = await canvasToBlob(canvas);
      const thumb = await shrink(canvas, THUMB_EDGE);
      setShot({ canvas, blob, thumb, url: URL.createObjectURL(blob), settings: taken, name: room.name });
    } catch (e) {
      console.error(e);
      if (canvas) { canvas.width = 0; canvas.height = 0; }
      toast((e as Error).message === 'size' ? '這台裝置做不出這麼大的照片，請降低解析度' : '拍照失敗，請再試一次');
    } finally {
      setBusy(false);
    }
  };

  const closeShot = () => {
    if (!shot) return;
    URL.revokeObjectURL(shot.url);
    shot.canvas.width = 0;
    shot.canvas.height = 0;
    setShot(null);
  };

  return (
    <>
      {flash && <div class="photo-flash" />}
      {plan && !album && <PhotoFrame plan={plan} />}
      <div ref={barRef} class="photobar" onPointerDown={(e) => e.stopPropagation()}>
        {pop && plan && (
          <div class="popover bar-pop photo-pop" ref={popRef}>
            {pop === 'style' && <StylePop value={settings.style} onChange={(style) => patch({ style })} />}
            {pop === 'ratio' && <RatioPop settings={settings} onChange={patch} />}
            {pop === 'scene' && <ScenePop settings={settings} roomBg={room.environmentSettings.background} hasExterior={hasExterior} walls={s.photoWalls} onChange={patch} onWall={(side, v) => studio.setPhotoWall(side, v)} />}
            {pop === 'text' && <TextPop settings={settings} onInfo={info} />}
            {pop === 'size' && <SizePop settings={settings} plan={plan} onChange={patch} />}
          </div>
        )}
        <IconButton icon={I.mdiClose} label="離開拍照 (Esc)" tone="ghost" onClick={() => studio.setPhoto(false)} />
        <span class="bar-sep" />
        <IconButton icon={STYLE_META[settings.style].icon} label={`樣式：${STYLE_META[settings.style].label}`} active={pop === 'style'} onClick={() => toggle('style')} />
        <button type="button" class={`photo-ratio-btn ${pop === 'ratio' ? 'is-on' : ''}`} aria-label="畫布比例" data-tip="畫布比例" onClick={() => toggle('ratio')}>
          <RatioGlyph aspect={plan?.aspect ?? 1} size={22} />
        </button>
        <Segmented<'auto' | 'view'>
          label="取景"
          value={settings.framing}
          onChange={(framing) => { applied.current = null; patch({ framing }); }}
          options={[
            { value: 'auto', icon: I.mdiImageFilterCenterFocus, label: '自動對準整個房間' },
            { value: 'view', icon: I.mdiCursorMove, label: '自訂範圍（拖曳、縮放畫面）' },
          ]}
        />
        <IconButton icon={I.mdiPaletteOutline} label="背景與牆面" active={pop === 'scene'} onClick={() => toggle('scene')} />
        {settings.style !== 'transparent' && <IconButton icon={I.mdiFormatText} label="照片文字" active={pop === 'text' || hasInfo(settings)} onClick={() => toggle('text')} />}
        <button type="button" class={`photo-size-btn ${pop === 'size' ? 'is-on' : ''} ${plan && !plan.check.ok ? 'is-bad' : ''}`} aria-label="解析度" data-tip="解析度" onClick={() => toggle('size')}>
          {plan && !plan.check.ok && <Icon path={I.mdiAlertOutline} size={18} />}
          <span>{plan ? `${plan.size.w}×${plan.size.h}` : '—'}</span>
        </button>
        <span class="bar-sep" />
        <IconButton icon={I.mdiImageAlbum} label="相簿" onClick={() => { setPop(null); setAlbum(true); }} />
        <IconButton icon={busy ? I.mdiLoading : I.mdiCameraIris} label="拍照" tone="accent" size="lg" class={busy ? 'is-spin' : ''} disabled={busy || !plan} onClick={() => void shoot()} />
      </div>
      {shot && <ShotSheet shot={shot} onName={(name) => setShot({ ...shot, name })} onClose={closeShot} onCoverChanged={onCoverChanged} />}
      {album && <PhotoAlbum onClose={() => setAlbum(false)} onCoverChanged={onCoverChanged} />}
    </>
  );
}

const hasInfo = (s: PhotoSettings) => !!(s.info.title || s.info.note || s.info.roomName || s.info.date || s.info.collections);

/** Dims what is outside the picture; the style's margins (paper, text) are dimmed less. */
function PhotoFrame({ plan }: { plan: ShotPlan }) {
  const c = plan.canvasClient, p = plan.photoClient;
  const W = window.innerWidth, H = window.innerHeight;
  const rect = (b: Box) => `M${b.x},${b.y}h${b.w}v${b.h}h${-b.w}z`;
  return (
    <svg class="photo-frame" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <path d={`M0,0H${W}V${H}H0z${rect(c)}`} fill-rule="evenodd" class="photo-frame-out" />
      <path d={`${rect(c)}${rect(p)}`} fill-rule="evenodd" class="photo-frame-margin" />
      <rect x={c.x} y={c.y} width={c.w} height={c.h} class="photo-frame-edge" />
    </svg>
  );
}

export function RatioGlyph({ aspect, size }: { aspect: number; size: number }) {
  const k = 0.8 * size;
  const w = aspect >= 1 ? k : k * aspect, h = aspect >= 1 ? k / aspect : k;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <rect x={(size - w) / 2} y={(size - h) / 2} width={w} height={h} rx={2} fill="none" stroke="currentColor" stroke-width={2} />
    </svg>
  );
}

function StylePop({ value, onChange }: { value: PhotoStyle; onChange: (s: PhotoStyle) => void }) {
  return (
    <div class="photo-styles" role="radiogroup" aria-label="樣式">
      {STYLES.map((id) => (
        <button type="button" role="radio" aria-checked={id === value} aria-label={STYLE_META[id].label} data-tip={STYLE_META[id].label} class={`photo-style ${id === value ? 'is-on' : ''}`} onClick={() => onChange(id)}>
          <Icon path={STYLE_META[id].icon} size={26} />
        </button>
      ))}
    </div>
  );
}

function RatioPop({ settings, onChange }: { settings: PhotoSettings; onChange: (p: Partial<PhotoSettings>) => void }) {
  const custom = settings.custom ?? { w: 3, h: 2 };
  const num = (v: string) => Math.max(0.1, Math.min(9999, parseFloat(v) || 1));
  return (
    <div class="photo-ratios">
      <div class="photo-ratio-grid" role="radiogroup" aria-label="畫布比例">
        {PHOTO_RATIOS.map((r) => {
          const on = r.id === settings.ratio;
          const aspect = r.w ? r.w / r.h! : r.id === 'custom' ? custom.w / custom.h : 1;
          return (
            <button type="button" role="radio" aria-checked={on} aria-label={r.name} class={`photo-ratio ${on ? 'is-on' : ''}`}
              onClick={() => onChange(r.id === 'custom' ? { ratio: 'custom', custom } : { ratio: r.id as PhotoRatioId })}>
              {r.id === 'auto' ? <Icon path={I.mdiFitToScreenOutline} size={22} /> : <RatioGlyph aspect={aspect} size={22} />}
              <span>{r.id === 'auto' ? '' : r.name}</span>
            </button>
          );
        })}
      </div>
      {settings.ratio === 'custom' && (
        <div class="photo-custom">
          <input class="text-input" inputMode="decimal" aria-label="寬" value={custom.w} onChange={(e) => onChange({ custom: { ...custom, w: num((e.target as HTMLInputElement).value) } })} />
          <Icon path={I.mdiClose} size={16} />
          <input class="text-input" inputMode="decimal" aria-label="高" value={custom.h} onChange={(e) => onChange({ custom: { ...custom, h: num((e.target as HTMLInputElement).value) } })} />
        </div>
      )}
    </div>
  );
}

function ScenePop({ settings, roomBg, hasExterior, walls, onChange, onWall }: {
  settings: PhotoSettings; roomBg: string; hasExterior: boolean; walls: { left: boolean; right: boolean };
  onChange: (p: Partial<PhotoSettings>) => void; onWall: (side: 'left' | 'right', v: boolean) => void;
}) {
  const bgId = settings.background === null ? 'transparent' : settings.background;
  const [hex, setHex] = useState(settings.background && settings.background !== 'room' ? settings.background : '');
  const transparentStyle = settings.style === 'transparent';
  return (
    <div class="photo-scene">
      {!transparentStyle && (
        <>
          <Swatches
            label="背景"
            value={BG.includes(bgId) ? bgId : undefined}
            size={28}
            onChange={(id) => onChange({ background: id === 'transparent' ? null : id })}
            colors={BG.map((c) => ({ id: c, color: c === 'room' ? roomBg : c, label: c === 'room' ? '房間背景' : c === 'transparent' ? '透明' : c }))}
          />
          <form class="photo-hex" onSubmit={(e) => { e.preventDefault(); const m = HEX.exec(hex.trim()); if (m) onChange({ background: `#${m[1].toLowerCase()}` }); }}>
            <span class="swatch" style={{ width: 28, height: 28, background: HEX.test(hex.trim()) ? `#${HEX.exec(hex.trim())![1]}` : 'transparent' }} />
            <input class="text-input" aria-label="自訂背景色" placeholder="#ffffff" maxLength={7} value={hex}
              onInput={(e) => setHex((e.target as HTMLInputElement).value)}
              onBlur={() => { const m = HEX.exec(hex.trim()); if (m) onChange({ background: `#${m[1].toLowerCase()}` }); }} />
          </form>
        </>
      )}
      <div class="row">
        <Toggle icon={I.isoLeftWall} stroke label="左牆" on={walls.left} onChange={(v) => onWall('left', v)} />
        <Toggle icon={I.isoRightWall} stroke label="右牆" on={walls.right} onChange={(v) => onWall('right', v)} />
        {hasExterior && <Toggle icon={I.mdiForestOutline} label="包含外景" on={settings.exterior} onChange={(exterior) => onChange({ exterior })} />}
      </div>
    </div>
  );
}

function TextPop({ settings, onInfo }: { settings: PhotoSettings; onInfo: (p: Partial<PhotoSettings['info']>) => void }) {
  const i = settings.info;
  return (
    <div class="photo-text">
      <label class="field">
        <Icon path={I.mdiFormatTitle} size={20} />
        <input class="text-input" aria-label="自訂標題" placeholder="標題" maxLength={PHOTO_LIMITS.title} value={i.title ?? ''} onInput={(e) => onInfo({ title: (e.target as HTMLInputElement).value })} />
      </label>
      <div class="row">
        <Toggle icon={I.mdiHomeOutline} label="房間名稱" on={!!i.roomName} onChange={(v) => onInfo({ roomName: v })} />
        <Toggle icon={I.mdiCalendarOutline} label="日期" on={!!i.date} onChange={(v) => onInfo({ date: v })} />
        <Toggle icon={I.mdiBookshelf} label="家具系列" on={!!i.collections} onChange={(v) => onInfo({ collections: v })} />
      </div>
      <label class="field">
        <Icon path={I.mdiNoteTextOutline} size={20} />
        <textarea class="text-input photo-note" aria-label="短文字" placeholder="短文字" rows={2} maxLength={PHOTO_LIMITS.note} value={i.note ?? ''} onInput={(e) => onInfo({ note: (e.target as HTMLTextAreaElement).value })} />
      </label>
    </div>
  );
}

function SizePop({ settings, plan, onChange }: { settings: PhotoSettings; plan: ShotPlan; onChange: (p: Partial<PhotoSettings>) => void }) {
  const preset = RESOLUTION_PRESETS.find((p) => p.edge === settings.edge);
  const [custom, setCustom] = useState(preset ? '' : String(settings.edge));
  const applyCustom = () => {
    const n = Math.round(parseFloat(custom));
    if (!isFinite(n)) return;
    const edge = Math.max(CUSTOM_EDGE.min, Math.min(CUSTOM_EDGE.max, n));
    setCustom(String(edge));
    onChange({ edge });
  };
  return (
    <div class="photo-size">
      <div class="row">
        <Segmented<number>
          label="解析度"
          value={preset ? preset.edge : -1}
          onChange={(edge) => { setCustom(''); onChange({ edge }); }}
          options={RESOLUTION_PRESETS.map((p) => ({ value: p.edge, text: p.id === 1 ? '標準' : `${p.id}x`, label: `${p.edge} px` }))}
        />
        <form class="photo-edge" onSubmit={(e) => { e.preventDefault(); applyCustom(); }}>
          <Icon path={I.mdiImageSizeSelectLarge} size={20} />
          <input class={`text-input ${preset ? '' : 'is-on'}`} inputMode="numeric" aria-label={`自訂長邊 px（${CUSTOM_EDGE.min}–${CUSTOM_EDGE.max}）`} placeholder="px" value={custom}
            onInput={(e) => setCustom((e.target as HTMLInputElement).value.replace(/[^\d]/g, ''))} onBlur={applyCustom} />
        </form>
      </div>
      <div class="photo-dims">{plan.size.w} × {plan.size.h} px</div>
      {!plan.check.ok && (
        <div class="photo-warn" role="alert">
          <Icon path={I.mdiAlertOutline} size={20} />
          <span>這台裝置最多約 {plan.check.maxEdge} px</span>
          <TextButton tone="accent" onClick={() => { setCustom(String(plan.check.maxEdge)); onChange({ edge: plan.check.maxEdge }); }}>改用 {plan.check.maxEdge} px</TextButton>
        </div>
      )}
    </div>
  );
}

function ShotSheet({ shot, onName, onClose, onCoverChanged }: { shot: Shot; onName: (n: string) => void; onClose: () => void; onCoverChanged: () => void }) {
  const [s, studio] = useStudio();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { console.error(e); toast((e as Error).message || '失敗，請再試一次'); } finally { setBusy(false); }
  };
  const name = shot.name.trim() || s.room.name;

  const save = () => run(async () => {
    let image = shot.blob;
    // very large pictures are kept as high quality WebP when PNG would not fit
    if (image.size > PHOTO_MAX_BYTES) image = await canvasToBlob(shot.canvas, 'image/webp', 0.92);
    await photosRepo.save({ name, image, thumb: shot.thumb, width: shot.canvas.width, height: shot.canvas.height, room: s.sandbox ? undefined : { id: s.room.id, name: s.room.name }, settings: shot.settings });
    setSaved(true);
    toast('已存入相簿');
  });
  const cover = () => run(async () => {
    const id = await putAsset(await shrink(shot.canvas, COVER_EDGE));
    await studio.setCover(id);
    onCoverChanged();
    toast('已設為房間封面');
  });

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);

  return (
    <div class="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div class="sheet photo-sheet" role="dialog" aria-label="照片">
        <div class="sheet-head">
          <input class="text-input sheet-name" aria-label="照片名稱" maxLength={PHOTO_LIMITS.name} value={shot.name} onInput={(e) => onName((e.target as HTMLInputElement).value)} />
          <IconButton icon={I.mdiClose} label="關閉" tone="ghost" onClick={onClose} />
        </div>
        <div class="sheet-body">
          <div class={`photo-preview ${shot.settings.style === 'transparent' || shot.settings.background === null ? 'is-clear' : ''}`}>
            <img src={shot.url} alt="" draggable={false} />
          </div>
          <div class="photo-dims">{shot.canvas.width} × {shot.canvas.height} px</div>
          <div class="sheet-actions photo-actions">
            <TextButton tone="accent" disabled={busy || saved} onClick={() => void save()}><Icon path={saved ? I.mdiCheck : I.mdiImageAlbum} size={18} />{saved ? '已存入相簿' : '存入相簿'}</TextButton>
            <TextButton disabled={busy} onClick={() => downloadBlob(shot.blob, `${safeFileName(name)}.png`)}><Icon path={I.mdiDownload} size={18} />下載 PNG</TextButton>
            {!s.sandbox && <TextButton disabled={busy} onClick={() => void cover()}><Icon path={I.mdiImageCheckOutline} size={18} />設為房間封面</TextButton>}
          </div>
        </div>
      </div>
    </div>
  );
}
