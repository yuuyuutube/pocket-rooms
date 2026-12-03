/**
 * One furniture's page in the collection: large preview (directions, colours), series, size,
 * placement, surfaces, the player's tags, credits and which rooms use it. Quick actions:
 * favourite, use in the current room, edit in the lab, copy, export, archive.
 * Built-in definitions are never rewritten: editing them means making a custom copy.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { useStudio } from '../hooks';
import { Icon, IconButton, TextButton } from '../components/controls';
import { dialogs, toast } from '../components/overlays';
import * as I from '../icons';
import type { FurnitureDefinition, PlacementMode, Rotation } from '../../model/types';
import type { FurnitureUse } from '../../data/furnitureUsage';
import { FURNITURE_CATEGORY_LABEL, rotationCount } from '../../data/furnitureSearch';
import { placementModes } from '../../engine/geometry';
import { seriesOf } from '../../model/collection';
import { downloadBlob, safeFileName } from '../../render/photo';
import { formatDate } from '../world/common';
import { FURNITURE_CATEGORY_ICON, FurnitureThumb } from './shared';
import { useFurnitureThumb } from '../thumbs';

const MODE: Record<PlacementMode, { icon: string; label: string }> = {
  ground: { icon: I.mdiFloorPlan, label: '地板' },
  surface: { icon: I.mdiTableChair, label: '桌面' },
  wall: { icon: I.mdiImageFrame, label: '壁掛' },
  spatial: { icon: I.mdiCubeOutline, label: '自由懸空' },
};

export function FurnitureSheet({ def, use, onClose, onPlace, onOpenLab, onOpenRoom, onOpenSeries, onDuplicated }: {
  def: FurnitureDefinition; use?: FurnitureUse;
  onClose: () => void; onPlace: (variant?: string) => void; onOpenLab: () => void;
  onOpenRoom: (id: string) => void; onOpenSeries: (id: string) => void; onDuplicated: (id: string) => void;
}) {
  const [s, studio] = useStudio();
  const catalog = studio.catalog;
  const [variant, setVariant] = useState<string | undefined>(def.variants[0]?.id);
  const [rot, setRot] = useState<Rotation>(def.availableRotations[0] ?? 0);
  const [tag, setTag] = useState('');
  const [busy, setBusy] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => { sheetRef.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { setVariant(def.variants[0]?.id); setRot(def.availableRotations[0] ?? 0); }, [def.id]);

  const builtIn = catalog.isBuiltIn(def.id);
  const archived = catalog.isArchived(def.id);
  const fav = s.favorites.includes(def.id);
  const tags = catalog.meta(def.id).tags ?? [];
  const series = seriesOf(def, catalog.collections);
  const rotations = def.availableRotations;

  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { console.error(e); void dialogs.alert('操作失敗'); } finally { setBusy(false); }
  };
  const addTag = () => {
    const t = tag.trim().slice(0, 20);
    setTag('');
    if (!t || tags.includes(t)) return;
    if (tags.length >= 12) return toast('最多 12 個標籤');
    void run(() => catalog.setMeta(def.id, { tags: [...tags, t] }));
  };
  const duplicate = () => run(async () => {
    const copy = await catalog.duplicateDefinition(def.id);
    if (!copy) return;
    toast(`已建立「${copy.name}」`);
    onDuplicated(copy.id);
  });
  const exportZip = () => run(async () => {
    const { exportItems } = await import('../../lab/packStore');
    const zip = await exportItems([def], catalog);
    downloadBlob(new Blob([zip as BlobPart], { type: 'application/zip' }), `${safeFileName(def.name)}.zip`);
  });
  const archive = () => run(async () => {
    if (!archived) {
      const n = use?.rooms.length ?? 0;
      const ok = await dialogs.confirm({ message: `${n ? `${n} 個房間正在使用。` : ''}封存後收藏欄不再顯示；已經布置的房間不受影響，隨時可以取消封存`, ok: '封存' });
      if (!ok) return;
    }
    await catalog.archiveFurniture(def.id, !archived);
  });
  const nextRot = () => setRot(rotations[(rotations.indexOf(rot) + 1) % rotations.length]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !dialogs.isOpen()) { e.stopPropagation(); onClose(); }
  };
  const sizeText = def.placementType === 'wall' ? `${def.footprint.w} × ${def.height}` : `${def.footprint.w} × ${def.footprint.d}`;

  return (
    <div class="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={onKey}>
      <div class="sheet furn-sheet" role="dialog" aria-modal="true" aria-label={def.name} tabIndex={-1} ref={sheetRef}>
        <div class="sheet-head">
          <h2 class="sheet-title">{def.name}</h2>
          <div class="grow" />
          <IconButton icon={I.mdiClose} label="關閉" tone="ghost" onClick={onClose} />
        </div>
        <div class="sheet-body">
          <div class={`furn-preview ${archived ? 'is-archived' : ''}`}>
            <PreviewImage def={def} variant={variant} rot={rot} />
            {rotations.length > 1 && (
              <div class="sheet-cover-tools">
                <IconButton icon={I.mdiRotateRight} label={`轉向（${rotationCount(def)} 個方向）`} size="sm" onClick={nextRot} />
              </div>
            )}
          </div>
          {def.variants.length > 1 && (
            <div class="furn-variants" role="radiogroup" aria-label="配色">
              {def.variants.map((v) => (
                <button type="button" key={v.id} role="radio" aria-checked={v.id === variant} aria-label={v.name ?? v.id} data-tip={v.name ?? v.id}
                  class={`swatch ${v.id === variant ? 'is-on' : ''}`} style={{ background: v.swatch, width: 30, height: 30 }} onClick={() => setVariant(v.id)} />
              ))}
            </div>
          )}

          <div class="sheet-actions">
            <TextButton tone="accent" onClick={() => onPlace(variant)} disabled={busy || !!s.sandbox}><Icon path={I.mdiPlusCircleOutline} size={18} />放進房間</TextButton>
            <IconButton icon={fav ? I.mdiHeart : I.mdiHeartOutline} label={fav ? '取消最愛' : '加入最愛'} active={fav} onClick={() => studio.toggleFavorite(def.id)} />
            {!builtIn && <IconButton icon={I.mdiHammerWrench} label="在家具工坊編輯" onClick={onOpenLab} />}
            <IconButton icon={I.mdiContentCopy} label={builtIn ? '複製為自訂家具' : '複製為新家具'} onClick={() => void duplicate()} />
            {!builtIn && <IconButton icon={I.mdiFileExportOutline} label="匯出家具檔" onClick={() => void exportZip()} />}
            <IconButton icon={archived ? I.mdiArchiveRemoveOutline : I.mdiArchiveOutline} label={archived ? '取消封存' : '封存'} onClick={() => void archive()} />
          </div>

          {series.length > 0 && (
            <div class="chip-row" aria-label="所屬系列">
              {series.map((c) => (
                <button type="button" key={c.id} class="chip" onClick={() => onOpenSeries(c.id)}>
                  <span class="chip-dot" style={{ background: c.color }} />{c.name}
                </button>
              ))}
            </div>
          )}

          <dl class="sheet-info">
            <div data-tip="分類"><dt><Icon path={FURNITURE_CATEGORY_ICON[def.category]} size={18} /></dt><dd>{FURNITURE_CATEGORY_LABEL[def.category]}</dd></div>
            <div data-tip={def.placementType === 'wall' ? '寬 × 高' : '占地'}><dt><Icon path={I.isoWidth} size={18} /></dt><dd>{sizeText}</dd></div>
            <div data-tip="高度"><dt><Icon path={I.mdiArrowExpandUp} size={18} /></dt><dd>{def.height}</dd></div>
            <div data-tip="方向"><dt><Icon path={I.mdiRotateRight} size={18} /></dt><dd>{rotations.length}</dd></div>
            <div data-tip="配色"><dt><Icon path={I.mdiPaletteOutline} size={18} /></dt><dd>{Math.max(1, def.variants.length)}</dd></div>
            <div data-tip="承載面"><dt><Icon path={I.mdiLayersTripleOutline} size={18} /></dt><dd>{def.surfaces.length}</dd></div>
            <div class="is-wide" data-tip="擺放方式"><dt><Icon path={I.mdiCubeOutline} size={18} /></dt>
              <dd class="mode-list">{placementModes(def).map((m) => <span key={m}><Icon path={MODE[m].icon} size={15} />{MODE[m].label}</span>)}</dd>
            </div>
            {(def.creator || def.source) && (
              <div class="is-wide" data-tip="素材來源"><dt><Icon path={I.mdiAccountOutline} size={18} /></dt><dd>{[def.creator, def.source].filter(Boolean).join('・')}</dd></div>
            )}
            {!builtIn && <div data-tip="建立日期"><dt><Icon path={I.mdiCalendarOutline} size={18} /></dt><dd>{formatDate(def.createdAt)}</dd></div>}
            {!builtIn && <div data-tip="最後更新"><dt><Icon path={I.mdiClockOutline} size={18} /></dt><dd>{formatDate(def.updatedAt, true)}</dd></div>}
          </dl>

          <section class="sheet-sec" aria-label="標籤">
            <div class="chip-row">
              {def.tags.map((t) => <span class="chip is-tag is-fixed" key={`d-${t}`}>{t}</span>)}
              {tags.map((t) => (
                <span class="chip is-tag" key={t}>
                  <Icon path={I.mdiTagOutline} size={14} />{t}
                  <button type="button" class="chip-x" aria-label={`移除標籤 ${t}`} onClick={() => void run(() => catalog.setMeta(def.id, { tags: tags.filter((x) => x !== t) }))}>
                    <Icon path={I.mdiClose} size={14} />
                  </button>
                </span>
              ))}
              <form class="tag-add" onSubmit={(e) => { e.preventDefault(); addTag(); }}>
                <Icon path={I.mdiTagOutline} size={16} />
                <input class="tag-input" value={tag} maxLength={20} placeholder="新增標籤" aria-label="新增標籤"
                  onInput={(e) => setTag((e.target as HTMLInputElement).value)} onBlur={addTag} />
              </form>
            </div>
          </section>

          <section class="sheet-sec" aria-label="使用中的房間">
            <div class="sec-head">
              <Icon path={I.mdiHomeOutline} size={20} />
              <span class="sec-count">{use?.total ?? 0}</span>
              {use?.snapshots ? <span class="sec-note" data-tip="快照">＋<Icon path={I.mdiBackupRestore} size={15} />{use.snapshots}</span> : null}
            </div>
            {use?.rooms.length ? (
              <ul class="use-list">
                {use.rooms.map((r) => (
                  <li key={r.roomId}>
                    <button type="button" class="use-item" onClick={() => onOpenRoom(r.roomId)} aria-label={`進入 ${r.name}`}>
                      <span class="use-name">{r.name}</span>
                      <span class="use-count">{r.count}</span>
                      <Icon path={I.mdiChevronRight} size={18} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}

/** Procedural art is vector (any size); image furniture gets a larger raster than the inventory. */
function PreviewImage({ def, variant, rot }: { def: FurnitureDefinition; variant?: string; rot: Rotation }) {
  const src = useFurnitureThumb(def, variant, rot, 480);
  return src ? <img src={src} alt="" draggable={false} /> : <FurnitureThumb def={def} />;
}
