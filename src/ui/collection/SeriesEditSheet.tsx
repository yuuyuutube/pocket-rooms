/**
 * Series settings. Custom series: every field. Built-in series: only the player's own
 * presentation (cover, demo room, archive); their text always comes from the game.
 * Every change is saved immediately; nothing here deletes furniture.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { useStudio } from '../hooks';
import { Icon, IconButton, Swatches } from '../components/controls';
import { dialogs, toast } from '../components/overlays';
import * as I from '../icons';
import type { CollectionDef, FurnitureDefinition } from '../../model/types';
import type { UsageIndex } from '../../data/furnitureUsage';
import { assetUrl, putAssetDedup } from '../../data/assets';
import { canvasToBlob } from '../../render/photo';
import { formatDate } from '../world/common';
import { demoRoomOf } from './shared';

const COLORS = ['#f2788f', '#e8a0b4', '#cb594d', '#b95466', '#e0a060', '#d9b44a', '#8fb35a', '#387c64', '#6db9de', '#5b7fc7', '#9a7cc9', '#8a6a55'];
const COVER_MAX = 1600;

async function coverFromFile(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('只能使用 PNG、JPEG 或 WebP 圖片');
  if (file.size > 12 * 1024 * 1024) throw new Error('圖片太大（上限 12MB）');
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, COVER_MAX / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  let blob = await canvasToBlob(c, 'image/webp', 0.9);
  if (blob.type !== 'image/webp') blob = await canvasToBlob(c, 'image/png');
  return putAssetDedup(blob);
}

function parseDay(v: string): number | undefined | null {
  if (!v.trim()) return undefined;
  const m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(v.trim());
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], 3);
  return isFinite(t) ? t : null;
}

export function SeriesEditSheet({ c, members, usage, onClose, onGone }: {
  c: CollectionDef; members: readonly FurnitureDefinition[]; usage: UsageIndex; onClose: () => void; onGone: () => void;
}) {
  const [s, studio] = useStudio();
  const catalog = studio.catalog;
  const [coverUrl, setCoverUrl] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => { sheetRef.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    let alive = true;
    void (c.cover ? assetUrl(c.cover) : Promise.resolve(undefined)).then((u) => alive && setCoverUrl(u));
    return () => { alive = false; };
  }, [c.cover]);

  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { void dialogs.alert((e as Error).message || '儲存失敗'); } finally { setBusy(false); }
  };
  const patch = (p: Partial<CollectionDef>) => run(() => catalog.saveCollection({ ...catalog.collection(c.id)!, ...p }));
  const text = (k: 'name' | 'subtitle' | 'description' | 'version' | 'creator') => (e: Event) => {
    const v = (e.target as HTMLInputElement | HTMLTextAreaElement).value.trim();
    if (v === (c[k] ?? '')) return;
    if (k === 'name' && !v) return;
    void patch({ [k]: v || undefined });
  };

  const autoDemo = demoRoomOf({ ...c, demoRoom: undefined }, members, usage, s.rooms);
  const rooms = s.rooms.filter((r) => !r.archived);
  const primaryCount = catalog.all().filter((d) => d.collectionId === c.id).length;
  const others = catalog.liveCollections().filter((x) => x.id !== c.id);

  const merge = () => run(async () => {
    const id = await dialogs.choose({
      message: `把「${c.name}」的 ${members.length} 件家具併入哪個系列？`,
      detail: ['家具都會保留；合併後這個系列會被刪除。'],
      options: [...others.map((x) => ({ id: x.id, text: x.name })), { id: '', text: '取消' }],
    });
    if (!id) return;
    await catalog.mergeSeries(c.id, id);
    toast('已合併');
    onGone();
  });
  const remove = () => run(async () => {
    const ok = await dialogs.confirm({ message: `刪除系列「${c.name}」？家具不會被刪除。`, ok: '刪除', danger: true });
    if (!ok) return;
    await catalog.deleteCollection(c.id);
    onGone();
  });

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !dialogs.isOpen()) { e.stopPropagation(); onClose(); }
  };
  const release = c.releasedAt ? formatDate(c.releasedAt) : '';

  return (
    <div class="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={onKey}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={`${c.name} 設定`} tabIndex={-1} ref={sheetRef}>
        <div class="sheet-head">
          <h2 class="sheet-title">{c.name}</h2>
          <div class="grow" />
          <IconButton icon={I.mdiClose} label="關閉" tone="ghost" onClick={onClose} />
        </div>
        <div class="sheet-body">
          <div class="sheet-cover series-cover-edit" style={{ background: `color-mix(in srgb, ${c.color} 22%, var(--ui-2))` }}>
            {coverUrl ? <img src={coverUrl} alt="" draggable={false} /> : <Icon path={I.mdiImageOutline} size={48} />}
            <div class="sheet-cover-tools">
              <IconButton icon={I.mdiImagePlusOutline} label="選擇封面圖片" size="sm" onClick={() => fileRef.current?.click()} />
              {c.cover && <IconButton icon={I.mdiImageAutoAdjust} label="改用自動封面" size="sm" onClick={() => void patch({ cover: undefined })} />}
            </div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => {
              const f = (e.target as HTMLInputElement).files?.[0];
              (e.target as HTMLInputElement).value = '';
              if (f) void run(async () => patch({ cover: await coverFromFile(f) }));
            }} />
          </div>

          {!c.builtIn && (
            <section class="sheet-sec form-sec">
              <label class="field"><Icon path={I.mdiFormatText} size={18} />
                <input class="text-input" defaultValue={c.name} maxLength={30} aria-label="系列名稱" placeholder="系列名稱" onBlur={text('name')} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
              </label>
              <label class="field"><Icon path={I.mdiTagTextOutline} size={18} />
                <input class="text-input" defaultValue={c.subtitle ?? ''} maxLength={40} aria-label="副標題" placeholder="副標題" onBlur={text('subtitle')} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
              </label>
              <textarea class="text-input text-area" defaultValue={c.description ?? ''} maxLength={400} rows={3} aria-label="系列簡介" placeholder="系列簡介" onBlur={text('description')} />
              <Swatches label="主題色" value={c.color} onChange={(color) => void patch({ color })} colors={COLORS.map((x) => ({ id: x, color: x, label: x }))} />
              <div class="field-row">
                <label class="field" data-tip="系列版本"><Icon path={I.mdiSourceBranch} size={18} />
                  <input class="text-input" defaultValue={c.version ?? ''} maxLength={16} aria-label="系列版本" placeholder="1.0" onBlur={text('version')} />
                </label>
                <label class="field" data-tip="發行日期"><Icon path={I.mdiCalendarOutline} size={18} />
                  <input class="text-input" defaultValue={release} maxLength={10} aria-label="發行日期" placeholder={formatDate(c.createdAt ?? Date.now())} inputMode="numeric"
                    onBlur={(e) => {
                      const t = parseDay((e.target as HTMLInputElement).value);
                      if (t === null) { toast('日期格式：2026/12/24'); (e.target as HTMLInputElement).value = release; return; }
                      if (t !== c.releasedAt) void patch({ releasedAt: t });
                    }} />
                </label>
              </div>
              <label class="field" data-tip="創作者"><Icon path={I.mdiAccountOutline} size={18} />
                <input class="text-input" defaultValue={c.creator ?? ''} maxLength={40} aria-label="創作者" placeholder="創作者" onBlur={text('creator')} />
              </label>
            </section>
          )}

          <section class="sheet-sec" aria-label="示範房間">
            <div class="sec-head"><Icon path={I.mdiHomeOutline} size={20} /></div>
            <div class="chip-row">
              <button type="button" class={`chip ${!c.demoRoom ? 'is-on' : ''}`} onClick={() => void patch({ demoRoom: undefined })} data-tip="使用最多這個系列家具的房間">
                <Icon path={I.mdiImageAutoAdjust} size={16} />{autoDemo?.name ?? '自動'}
              </button>
              {rooms.map((r) => (
                <button type="button" key={r.id} class={`chip ${c.demoRoom === r.id ? 'is-on' : ''}`} onClick={() => void patch({ demoRoom: r.id })}>{r.name}</button>
              ))}
            </div>
          </section>

          <div class="sheet-actions">
            <IconButton icon={c.archived ? I.mdiArchiveRemoveOutline : I.mdiArchiveOutline} label={c.archived ? '取消封存' : '封存系列'}
              onClick={() => void patch({ archived: c.archived ? undefined : true })} />
            {!c.builtIn && others.length > 0 && <IconButton icon={I.mdiSourceMerge} label="合併到其他系列" onClick={() => void merge()} />}
            {!c.builtIn && primaryCount === 0 && <IconButton icon={I.mdiDeleteOutline} label="刪除系列" tone="danger" onClick={() => void remove()} />}
          </div>
        </div>
      </div>
    </div>
  );
}
