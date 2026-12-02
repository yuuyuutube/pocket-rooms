/** PHOTO MODE: all editing UI hidden; a compact capture bar only. */
import { useEffect, useState } from 'preact/hooks';
import { useStudio } from './hooks';
import { IconButton, Segmented, Swatches, Toggle } from './components/controls';
import { toast } from './components/overlays';
import { canvasToBlob, capturePhoto, downloadBlob, safeFileName, type PhotoCrop } from '../render/photo';
import { putAsset } from '../data/assets';
import * as I from './icons';

const BG = ['room', '#ffffff', '#fdf6ec', '#fbe3e8', '#e6f1ec', '#e3edf7', '#3e3a4f', 'transparent'];

export function PhotoMode({ onCoverChanged }: { onCoverChanged: () => void }) {
  const [s, studio] = useStudio();
  const [bg, setBg] = useState('room');
  const [crop, setCrop] = useState<PhotoCrop>('auto');
  const [scale, setScale] = useState(2);
  const [includeExterior, setIncludeExterior] = useState(true);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    const exterior = studio.scene.exteriorVisible;
    studio.scene.setEditAidsVisible(false);
    return () => { studio.scene.setEditAidsVisible(true); studio.scene.setExteriorVisible(exterior); };
  }, []);

  const roomBg = s.room.environmentSettings.background;
  const background = bg === 'transparent' ? null : bg === 'room' ? roomBg : bg;

  const shoot = async (forCover: boolean) => {
    if (busy) return;
    setBusy(true);
    setFlash(true);
    setTimeout(() => setFlash(false), 260);
    try {
      const canvas = await capturePhoto(studio.scene, forCover
        ? { scale: 1, crop: 'auto', background: roomBg, maxEdge: 1200 }
        : { scale, crop, background, includeExterior });
      if (!canvas) throw new Error('empty');
      if (forCover) {
        const blob = await canvasToBlob(canvas, 'image/webp', 0.86).catch(() => canvasToBlob(canvas));
        const id = await putAsset(blob);
        await studio.setCover(id);
        onCoverChanged();
        toast('已設為封面');
      } else {
        const blob = await canvasToBlob(canvas);
        downloadBlob(blob, `${safeFileName(s.room.name)}.png`);
      }
    } catch (e) {
      console.error(e);
      toast('拍照失敗，請再試一次');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {flash && <div class="photo-flash" />}
      <div class="photobar">
        <IconButton icon={I.mdiClose} label="離開拍照 (Esc)" tone="ghost" onClick={() => studio.setPhoto(false)} />
        <span class="bar-sep" />
        <Swatches
          label="背景"
          value={bg}
          size={24}
          onChange={setBg}
          colors={BG.map((c) => ({ id: c, color: c === 'room' ? roomBg : c, label: c === 'room' ? '房間背景' : c === 'transparent' ? '透明' : c }))}
        />
        <span class="bar-sep" />
        {s.room.environmentSettings.exterior && <Toggle icon={I.mdiForestOutline} label="包含外景" on={includeExterior} onChange={(v) => { setIncludeExterior(v); studio.scene.setExteriorVisible(v); }} />}
        <Segmented<PhotoCrop>
          label="範圍"
          value={crop}
          onChange={setCrop}
          options={[
            { value: 'auto', icon: I.mdiCrop, label: '自動裁切整個房間' },
            { value: 'view', icon: I.mdiFullscreen, label: '目前畫面' },
          ]}
        />
        <Segmented<number>
          label="解析度"
          value={scale}
          onChange={setScale}
          options={[1, 2, 4].map((n) => ({ value: n, text: `${n}x`, label: `${n} 倍解析度` }))}
        />
        <span class="bar-sep" />
        <IconButton icon={I.mdiImageCheckOutline} label="設為房間封面" disabled={busy} onClick={() => void shoot(true)} />
        <IconButton icon={I.mdiDownload} label="下載 PNG" tone="accent" size="lg" disabled={busy} onClick={() => void shoot(false)} />
      </div>
    </>
  );
}
