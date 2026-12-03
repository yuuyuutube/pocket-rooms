import { useEffect, useState } from 'preact/hooks';
import type { ComponentType } from 'preact';
import { StudioCtx, useStudio } from './hooks';
import type { Studio } from '../studio/studio';
import { TopBar } from './TopBar';
import { Inventory } from './Inventory';
import { SelectionBar } from './SelectionBar';
import { ToolBar } from './ToolBar';
import { HeightPanel } from './HeightPanel';
import { WorldPanel } from './WorldPanel';
import { PhotoMode } from './PhotoMode';
import { IconButton } from './components/controls';
import { DialogHost, ToastHost, TooltipHost } from './components/overlays';
import { captureAutoThumb } from './autoThumb';
import * as I from './icons';

export const INV_OPEN_H = 206;
export const INV_CLOSED_H = 56;

export function App({ studio }: { studio: Studio }) {
  return (
    <StudioCtx.Provider value={studio}>
      <Shell />
      <DialogHost />
      <ToastHost />
      <TooltipHost />
    </StudioCtx.Provider>
  );
}

function Shell() {
  const [s, studio] = useStudio();
  const [invOpen, setInvOpen] = useState(() => window.innerHeight > 520);
  const [world, setWorld] = useState(false);
  const [coverTick, setCoverTick] = useState(0);
  const [lab, setLab] = useState<ComponentType<{ studio: Studio; onClose: () => void }> | null>(null);
  const openLab = async () => {
    studio.cancel();
    const m = await import('../lab/LabApp');
    setLab(() => m.LabApp);
  };
  (studio as Studio & { openLab?: () => void }).openLab = () => void openLab();
  const Lab = lab;

  const editing = s.mode === 'edit' && !s.photo;
  const invH = editing ? (invOpen ? INV_OPEN_H : INV_CLOSED_H) : 0;

  useEffect(() => {
    document.documentElement.style.setProperty('--room-bg', s.room.environmentSettings.background);
  }, [s.room.environmentSettings.background]);

  studio.insets = () => ({ top: s.photo ? 24 : 72, bottom: (s.photo ? 96 : invH) + 16, left: 16, right: 16 });
  const fit = () => studio.fitView();
  useEffect(() => { fit(); }, [s.room.id]);

  const openWorld = () => {
    captureAutoThumb(studio);
    studio.cancel();
    setWorld(true);
  };

  return (
    <div class={`shell ${s.photo ? 'is-photo' : ''} ${s.dragging ? 'is-dragging' : ''}`} style={{ '--inv-h': `${invH}px` }}>
      {!s.photo && <TopBar onWorld={openWorld} onLab={() => void openLab()} />}
      {editing && <SelectionBar />}
      {editing && <ToolBar />}
      {editing && <HeightPanel />}
      <div class="zoombar">
        <IconButton icon={I.mdiMagnifyPlusOutline} label="放大" size="sm" onClick={() => zoomBy(studio, 1.25)} />
        <IconButton icon={I.mdiMagnifyMinusOutline} label="縮小" size="sm" onClick={() => zoomBy(studio, 0.8)} />
        <IconButton icon={I.mdiFitToScreenOutline} label="置中顯示整個房間" size="sm" onClick={fit} />
      </div>
      {editing && <Inventory open={invOpen} onToggle={setInvOpen} />}
      {s.photo && <PhotoMode onCoverChanged={() => setCoverTick((n) => n + 1)} />}
      {world && <WorldPanel coverTick={coverTick} onClose={() => setWorld(false)} />}
      {Lab && <Lab studio={studio} onClose={() => { setLab(null); studio.refresh(); }} />}
    </div>
  );
}

function zoomBy(studio: Studio, f: number) {
  const r = studio.scene.canvas.getBoundingClientRect();
  studio.scene.zoomAt(r.left + r.width / 2, r.top + r.height / 2, f);
  studio.viewChanged();
}
