/**
 * FURNITURE PACK export (STAGE 4.3): a series (or the furniture picked from it) with every
 * image, optionally its demo room and its floors / wallpapers, and an automatic manifest.
 * Custom furniture and floors the room uses are packed too, so the ZIP rebuilds the series
 * in an empty world. Built-in furniture is never packed (every game has it).
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useStudio } from '../hooks';
import { Icon, IconButton, TextButton, Toggle } from '../components/controls';
import { dialogs, toast } from '../components/overlays';
import * as I from '../icons';
import type { CollectionDef, FurnitureDefinition, RoomData } from '../../model/types';
import type { UsageIndex } from '../../data/furnitureUsage';
import { roomsRepo } from '../../data/repo';
import { loadInstalledPacks, packOfSeries, type InstalledPack } from '../../data/packs';
import { exportPack } from '../../lab/packStore';
import { PACK_ID, PACK_VERSION } from '../../lab/packIO';
import { downloadBlob, safeFileName } from '../../render/photo';
import { CollectionTile, demoRoomOf } from './shared';

const bump = (v: string) => { const p = v.split('.').map(Number); while (p.length < 3) p.push(0); p[2]++; return p.join('.'); };
const packIdFor = (c: CollectionDef) => {
  const id = c.id.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^[^a-z0-9]+/, '').slice(0, 60);
  return PACK_ID.test(id) ? id : `pack-${Date.now().toString(36)}`;
};

export function PackExportSheet({ c, members, usage, onClose }: { c: CollectionDef; members: readonly FurnitureDefinition[]; usage: UsageIndex; onClose: () => void }) {
  const [s, studio] = useStudio();
  const catalog = studio.catalog;
  const custom = useMemo(() => members.filter((d) => !catalog.isBuiltIn(d.id)), [members]);
  const builtInN = members.length - custom.length;
  const materials = catalog.materials.filter((m) => m.collectionId === c.id && !m.archived);
  const demo = demoRoomOf(c, members, usage, s.rooms);
  const [chosen, setChosen] = useState<string[]>(() => custom.map((d) => d.id));
  const [withRoom, setWithRoom] = useState(!!demo);
  const [withMaterials, setWithMaterials] = useState(materials.length > 0);
  const [installed, setInstalled] = useState<InstalledPack | undefined>();
  const [version, setVersion] = useState(c.version ?? '1.0.0');
  const [busy, setBusy] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => { sheetRef.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    void loadInstalledPacks().then((all) => {
      const p = packOfSeries(all, c.id);
      setInstalled(p);
      if (p) setVersion(bump(p.version));
    });
  }, [c.id]);

  const toggle = (id: string) => setChosen((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const allOn = custom.length > 0 && chosen.length === custom.length;
  const versionOk = PACK_VERSION.test(version);
  const empty = !chosen.length && !(withRoom && demo) && !(withMaterials && materials.length);

  const run = async () => {
    if (busy || empty || !versionOk) return;
    setBusy(true);
    try {
      let rooms: RoomData[] = [];
      if (withRoom && demo) {
        const r = demo.id === studio.state.room.id && !studio.state.sandbox ? studio.state.room : await roomsRepo.get(demo.id);
        if (r) rooms = [r];
      }
      const res = await exportPack({
        packId: installed?.id ?? packIdFor(c), version, name: c.name, description: c.description, creator: c.creator,
        collection: c, furniture: custom.filter((d) => chosen.includes(d.id)), materials: withMaterials ? materials : [], rooms, installed,
      }, catalog);
      downloadBlob(new Blob([res.zip as BlobPart], { type: 'application/zip' }), `${safeFileName(c.name)}-v${version}.zip`);
      const extra = res.dependencies.furniture + res.dependencies.materials;
      toast(extra ? `已匯出（另含房間用到的 ${extra} 件家具 / 地板）` : '已匯出家具包');
      onClose();
    } catch (e) {
      console.error(e);
      void dialogs.alert((e as Error).message || '匯出失敗');
    } finally {
      setBusy(false);
    }
  };

  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !dialogs.isOpen() && !busy) { e.stopPropagation(); onClose(); } };
  return (
    <div class="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()} onKeyDown={onKey}>
      <div class="sheet pack-sheet" role="dialog" aria-modal="true" aria-label="匯出家具包" tabIndex={-1} ref={sheetRef} style={{ '--series': c.color }}>
        <div class="sheet-head">
          <Icon path={I.mdiPackageVariantClosed} size={22} />
          <h2 class="sheet-title">{c.name}</h2>
          <div class="grow" />
          <IconButton icon={I.mdiClose} label="關閉" tone="ghost" disabled={busy} onClick={onClose} />
        </div>
        <div class="sheet-body">
          <div class="pack-export-opts">
            <label class={`pack-version ${versionOk ? '' : 'is-bad'}`} data-tip="家具包版本">
              <Icon path={I.mdiTagOutline} size={18} />
              <span aria-hidden="true">v</span>
              <input class="text-input" value={version} inputMode="decimal" maxLength={20} aria-label="家具包版本" onInput={(e) => setVersion((e.target as HTMLInputElement).value.trim())} />
            </label>
            {demo && <Toggle on={withRoom} onChange={setWithRoom} icon={I.mdiHomeOutline} label={`包含示範房間「${demo.name}」`} />}
            {materials.length > 0 && <Toggle on={withMaterials} onChange={setWithMaterials} icon={I.mdiWallpaper} label={`包含這個系列的地板與壁紙（${materials.length}）`} />}
          </div>
          <section class="sheet-sec" aria-label="家具">
            <div class="sec-head">
              <button type="button" class={`import-check ${allOn ? 'is-on' : ''}`} role="checkbox" aria-checked={allOn} aria-label="全選" disabled={!custom.length}
                onClick={() => setChosen(allOn ? [] : custom.map((d) => d.id))}>
                <Icon path={allOn ? I.mdiCheckboxMarked : I.mdiCheckboxBlankOutline} size={22} />
              </button>
              <Icon path={I.mdiSofaOutline} size={20} /><span class="sec-count">{chosen.length}/{custom.length}</span>
              {builtInN > 0 && <span class="sec-note" data-tip="內建家具每個遊戲都有，不需要打包"><Icon path={I.mdiInformationOutline} size={15} />{builtInN}</span>}
            </div>
            {custom.length > 0 ? (
              <div class="coll-grid is-picker">
                {custom.map((d) => {
                  const on = chosen.includes(d.id);
                  return (
                    <CollectionTile key={d.id} def={d} onOpen={() => toggle(d.id)}>
                      <span class={`pick-mark ${on ? 'is-on' : ''}`} aria-hidden="true"><Icon path={on ? I.mdiCheckboxMarked : I.mdiCheckboxBlankOutline} size={20} /></span>
                    </CollectionTile>
                  );
                })}
              </div>
            ) : <div class="world-empty"><Icon path={I.mdiSofaOutline} size={40} /></div>}
          </section>
        </div>
        <div class="sheet-foot pack-foot">
          <TextButton disabled={busy} onClick={onClose}>取消</TextButton>
          <TextButton tone="accent" disabled={busy || empty || !versionOk} onClick={run}>
            <span class={`btn-glyph ${busy ? 'is-spin' : ''}`}><Icon path={busy ? I.mdiLoading : I.mdiTrayArrowUp} size={18} /></span>匯出
          </TextButton>
        </div>
      </div>
    </div>
  );
}
