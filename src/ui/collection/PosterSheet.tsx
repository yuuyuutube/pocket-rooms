/**
 * Series catalog poster: live preview and high resolution PNG export (render/poster.ts).
 * No prices, rarity or currency: every piece is simply part of the collection.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { useStudio } from '../hooks';
import { Icon, IconButton, Segmented, Swatches, TextButton, Toggle } from '../components/controls';
import { dialogs, toast } from '../components/overlays';
import * as I from '../icons';
import type { CollectionDef, FurnitureDefinition } from '../../model/types';
import { drawPoster, type PosterDensity, type PosterInput, type PosterOptions, type PosterRatio } from '../../render/poster';
import { canvasToBlob, downloadBlob, safeFileName } from '../../render/photo';
import { furnitureThumb, imageThumb } from '../thumbs';
import { formatDate } from '../world/common';
import type { SeriesImages } from './SeriesViews';
import { kvGet, kvSet } from '../../data/db';

function loadImage(src: string): Promise<HTMLImageElement | undefined> {
  return new Promise((ok) => {
    const i = new Image();
    i.decoding = 'async';
    i.onload = () => ok(i);
    i.onerror = () => ok(undefined);
    i.src = src;
  });
}

async function furnitureImage(def: FurnitureDefinition) {
  const src = def.art.kind === 'image' ? await imageThumb(def, undefined, undefined, 512) : furnitureThumb(def);
  return src ? loadImage(src) : undefined;
}

type Prefs = Omit<PosterOptions, 'scale' | 'font'>;
const DEFAULTS: Prefs = { ratio: '4:5', density: 'medium', names: true, variants: true, background: '#fff8f1' };

export function PosterSheet({ c, members, images, onClose }: { c: CollectionDef; members: readonly FurnitureDefinition[]; images: SeriesImages; onClose: () => void }) {
  useStudio();
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [scale, setScale] = useState(2);
  const [input, setInput] = useState<PosterInput | null>(null);
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const fontFamily = getComputedStyle(document.body).fontFamily;

  useEffect(() => {
    sheetRef.current?.focus({ preventScroll: true });
    void kvGet<Partial<Prefs>>('posterPrefs', {}).then((p) => setPrefs({ ...DEFAULTS, ...p }));
  }, []);
  const change = (p: Partial<Prefs>) => setPrefs((cur) => {
    const next = { ...cur, ...p };
    void kvSet('posterPrefs', next);
    return next;
  });

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [items, hero] = await Promise.all([
        Promise.all(members.map(async (def) => ({ def, image: await furnitureImage(def) }))),
        (images.demo ?? images.cover) ? loadImage((images.demo ?? images.cover)!) : Promise.resolve(undefined),
      ]);
      const release = c.releasedAt ?? c.createdAt;
      const footer = [release ? formatDate(release).replace(/\//g, '.') : '', c.version ? `v${c.version}` : ''].filter(Boolean).join('   ');
      if (alive) setInput({ series: c, items, hero, footer });
    })();
    return () => { alive = false; };
  }, [c, members, images.demo, images.cover]);

  useEffect(() => {
    if (!input || !canvasRef.current) return;
    const id = requestAnimationFrame(() => drawPoster(canvasRef.current!, input, { ...prefs, scale: 0.6, font: fontFamily }));
    return () => cancelAnimationFrame(id);
  }, [input, prefs]);

  const exportPng = async () => {
    if (!input || busy) return;
    setBusy(true);
    try {
      const canvas = document.createElement('canvas');
      drawPoster(canvas, input, { ...prefs, scale, font: fontFamily });
      const blob = await canvasToBlob(canvas, 'image/png');
      downloadBlob(blob, `${safeFileName(c.name)}-catalog.png`);
      toast(`已匯出 ${canvas.width}×${canvas.height}`);
    } catch (e) {
      console.error(e);
      void dialogs.alert('匯出失敗，試試較小的解析度');
    } finally {
      setBusy(false);
    }
  };

  const BGS = [
    { id: '#fff8f1', color: '#fff8f1', label: '奶油白' },
    { id: '#ffffff', color: '#ffffff', label: '白' },
    { id: tint(c.color), color: tint(c.color), label: '系列色' },
    { id: '#fdeef2', color: '#fdeef2', label: '粉紅' },
    { id: '#eef6f0', color: '#eef6f0', label: '薄荷' },
    { id: '#2f2a3a', color: '#2f2a3a', label: '夜色' },
  ];

  return (
    <div class="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => { if (e.key === 'Escape' && !dialogs.isOpen()) { e.stopPropagation(); onClose(); } }}>
      <div class="sheet poster-sheet" role="dialog" aria-modal="true" aria-label="系列型錄海報" tabIndex={-1} ref={sheetRef}>
        <div class="sheet-head">
          <h2 class="sheet-title">{c.name}</h2>
          <div class="grow" />
          <IconButton icon={I.mdiClose} label="關閉" tone="ghost" onClick={onClose} />
        </div>
        <div class="sheet-body">
          <div class="poster-preview">
            <canvas ref={canvasRef} aria-label="海報預覽" />
          </div>
          <div class="poster-opts">
            <Segmented label="比例" value={prefs.ratio} onChange={(ratio: PosterRatio) => change({ ratio })} options={(['4:5', '1:1', '9:16', '16:9'] as PosterRatio[]).map((r) => ({ value: r, text: r, label: `比例 ${r}` }))} />
            <Segmented label="家具大小" value={prefs.density} onChange={(density: PosterDensity) => change({ density })} options={[
              { value: 'large', text: '大', label: '家具排列：大' },
              { value: 'medium', text: '中', label: '家具排列：中' },
              { value: 'small', text: '小', label: '家具排列：小' },
            ]} />
            <div class="poster-toggles">
              <Toggle on={prefs.names} onChange={(names) => change({ names })} icon={I.mdiFormatText} label="顯示家具名稱" />
              <Toggle on={prefs.variants} onChange={(variants) => change({ variants })} icon={I.mdiPaletteOutline} label="顯示配色" />
            </div>
            <Swatches label="背景顏色" value={prefs.background} onChange={(background) => change({ background })} colors={BGS} size={30} />
          </div>
          <div class="sheet-actions poster-export">
            <Segmented label="解析度" value={scale} onChange={setScale} options={[1, 2, 3].map((k) => ({ value: k, text: `${k}x`, label: `${k} 倍解析度` }))} />
            <TextButton tone="accent" disabled={!input || busy} onClick={() => void exportPng()}><Icon path={I.mdiDownload} size={18} />PNG</TextButton>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A pale paper tint of the series colour. */
function tint(hex: string) {
  const n = parseInt(hex.slice(1, 7), 16);
  const mix = (v: number) => Math.round(v * 0.14 + 255 * 0.86);
  const r = mix((n >> 16) & 255), g = mix((n >> 8) & 255), b = mix(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}
