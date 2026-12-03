import { useEffect, useState } from 'preact/hooks';
import type { ComponentType } from 'preact';
import { StudioCtx, useStudio } from './hooks';
import type { Studio } from '../studio/studio';
import { TopBar } from './TopBar';
import { Inventory } from './Inventory';
import { SelectionBar } from './SelectionBar';
import { GroupBar } from './GroupBar';
import { ToolBar } from './ToolBar';
import { HeightPanel } from './HeightPanel';
import { CollectionPanel } from './collection/CollectionPanel';
import { WorldPanel } from './WorldPanel';
import { PhotoMode } from './PhotoMode';
import { IconButton } from './components/controls';
import { DialogHost, ToastHost, TooltipHost } from './components/overlays';
import { captureAutoThumb } from './autoThumb';
import { Tour, TOUR_STEPS, type TourStep } from './Tour';
import { prefs } from '../data/repo';
import { BlueprintLibrary } from './blueprints/BlueprintLibrary';
import { BlueprintSaveSheet, blueprintSave, type SaveOpts } from './blueprints/BlueprintSave';
import { blueprintLibrary } from './blueprints/common';
import { ArrayBar, LayerBar } from './BuildTools';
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
  const [collection, setCollection] = useState(false);
  const [bpLib, setBpLib] = useState<{ focus?: string } | null>(null);
  const [bpSave, setBpSave] = useState<SaveOpts | null>(null);
  useEffect(() => blueprintLibrary.register((focus) => { studio.cancel(); setBpLib({ focus }); }), []);
  useEffect(() => blueprintSave.register((o) => setBpSave(o)), []);
  /** Opens the lab, optionally on one published furniture (from the collection). */
  const openLab = async (publishedId?: string) => {
    studio.cancel();
    if (publishedId) {
      const h = await import('../lab/hooks');
      h.LabHooks.resume = { draftId: '', publishedId };
    }
    const m = await import('../lab/LabApp');
    setLab(() => m.LabApp);
  };
  (studio as Studio & { openLab?: () => void }).openLab = () => void openLab();
  const Lab = lab;
  const [tour, setTour] = useState<TourStep[] | null>(null);

  /** Puts the room in a state where every control the tour points at is visible. */
  const startTour = async () => {
    studio.cancel();
    studio.select(null);
    if (studio.state.photo) studio.setPhoto(false);
    if (studio.state.mode !== 'edit') studio.setMode('edit');
    setWorld(false);
    setCollection(false);
    setInvOpen(true);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    setTour(TOUR_STEPS.filter((st) => !st.target || st.target.some((sel) => document.querySelector(sel))));
  };
  const endTour = () => {
    setTour(null);
    void prefs.setTourSeen();
  };
  // first visit: show the tour once the room is on screen
  useEffect(() => {
    let t = 0;
    void prefs.tourSeen().then((seen) => {
      if (!seen) t = window.setTimeout(() => { if (!document.querySelector('.world, .lab, .collection')) void startTour(); }, 700);
    });
    return () => clearTimeout(t);
  }, []);

  const editing = s.mode === 'edit' && !s.photo;
  const invH = editing ? (invOpen ? INV_OPEN_H : INV_CLOSED_H) : 0;

  useEffect(() => {
    document.documentElement.style.setProperty('--room-bg', s.room.environmentSettings.background);
  }, [s.room.environmentSettings.background]);

  studio.insets = () => ({ top: s.photo ? 24 : 72, bottom: (s.photo ? 96 : invH) + 16, left: 16, right: 16 });
  const fit = () => studio.fitView();
  useEffect(() => { studio.restoreView(); }, [s.room.id]);

  const openWorld = () => {
    captureAutoThumb(studio);
    studio.cancel();
    setWorld(true);
  };

  return (
    <div class={`shell ${s.photo ? 'is-photo' : ''} ${s.dragging ? 'is-dragging' : ''}`} style={{ '--inv-h': `${invH}px` }}>
      {!s.photo && <TopBar onWorld={openWorld} onLab={() => void openLab()} />}
      {editing && <SelectionBar />}
      {editing && <GroupBar />}
      {editing && <ToolBar />}
      {editing && <HeightPanel />}
      {editing && <ArrayBar />}
      {editing && <LayerBar />}
      <div class="zoombar">
        <IconButton icon={I.mdiMagnifyPlusOutline} label="放大" size="sm" onClick={() => zoomBy(studio, 1.25)} />
        <IconButton icon={I.mdiMagnifyMinusOutline} label="縮小" size="sm" onClick={() => zoomBy(studio, 0.8)} />
        <IconButton icon={I.mdiFitToScreenOutline} label="置中顯示整個房間" size="sm" onClick={fit} />
        {editing && <IconButton icon={I.mdiEyedropper} label="吸管：點房間裡的家具，擺放相同的家具 (I)" size="sm" active={s.tool.kind === 'pick'} onClick={() => studio.togglePick()} />}
        {editing && <IconButton icon={I.mdiLayersOutline} label="高度篩選" size="sm" active={!!s.layer} onClick={() => studio.setLayer(s.layer ? null : { mode: 'above', z: studio.layerStart() })} />}
        {editing && <IconButton icon={I.mdiSelectionDrag} label="多選：點選加入、拖曳框選（桌機也可以按住 Shift）" size="sm" active={s.boxSelect} onClick={() => studio.setBoxSelect(!s.boxSelect)} />}
        {!s.sandbox && <IconButton icon={I.mdiHelpCircleOutline} label="說明" size="sm" onClick={() => void startTour()} />}
      </div>
      {editing && <Inventory open={invOpen} onToggle={setInvOpen} onCollection={s.sandbox ? undefined : () => { studio.cancel(); setCollection(true); }} />}
      {s.photo && <PhotoMode onCoverChanged={() => setCoverTick((n) => n + 1)} />}
      {world && <WorldPanel coverTick={coverTick} onClose={() => setWorld(false)} />}
      {collection && <CollectionPanel onClose={() => setCollection(false)} onOpenLab={(id) => { setCollection(false); void openLab(id); }} />}
      {Lab && <Lab studio={studio} onClose={() => { setLab(null); studio.refresh(); }} />}
      {bpLib && <BlueprintLibrary focus={bpLib.focus} onClose={() => setBpLib(null)} />}
      {bpSave && <BlueprintSaveSheet opts={bpSave} onClose={() => setBpSave(null)} />}
      {tour && <Tour steps={tour} onClose={endTour} />}
    </div>
  );
}

function zoomBy(studio: Studio, f: number) {
  const r = studio.scene.canvas.getBoundingClientRect();
  studio.scene.zoomAt(r.left + r.width / 2, r.top + r.height / 2, f);
  studio.viewChanged();
}
