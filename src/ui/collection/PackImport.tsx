/**
 * FURNITURE PACK import (STAGE 4.3): pick a ZIP -> read + validate -> preview (cover, counts,
 * storage, duplicates, version, missing pieces) -> choose items -> install -> the collection
 * shows the series. All rules live in lab/packIO (reading), lab/packPlan (decisions) and
 * lab/packInstall (writing); this file only shows them.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useStudio } from '../hooks';
import { Icon, IconButton, Segmented, TextButton } from '../components/controls';
import { dialogs, toast } from '../components/overlays';
import * as I from '../icons';
import type { Studio } from '../../studio/studio';
import type { CustomMaterial, FurnitureDefinition } from '../../model/types';
import { db } from '../../data/db';
import { roomsRepo } from '../../data/repo';
import { blueprintsRepo } from '../../data/blueprints';
import { sizeText } from '../blueprints/common';
import { loadInstalledPacks } from '../../data/packs';
import { buildUsageIndex } from '../../data/furnitureUsage';
import { FILE_PREFIX, readPack, type ImportItem, type ImportReport } from '../../lab/packIO';
import { blueprintNeeds, defaultChoices, itemAction, planPack, plannedBytes, roomNeeds, type ExistingPolicy, type ItemAction, type PackChoices, type PackPlan, type PlanContext, type PlanItem } from '../../lab/packPlan';
import { installPack } from '../../lab/packInstall';
import { packFilesFrom } from '../../lab/packStore';
import { importImageFile } from '../../lab/imageIO';
import { formatIssue } from '../../model/furnitureSchema';
import { floorList, wallList } from '../../art/materials';
import { GAME_VERSION } from '../../version';

const EXT_TYPE: Record<string, string> = { png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg' };

/** What this world has, for the plan (rooms include the open one and snapshots). */
export async function planContext(studio: Studio): Promise<PlanContext> {
  const cur = studio.state.sandbox ? undefined : studio.state.room;
  const rooms = [...(cur ? [cur] : []), ...(await roomsRepo.allRecords()).filter((r) => r.id !== cur?.id)];
  const usage = buildUsageIndex(rooms);
  const roomIds = new Set(rooms.map((r) => r.id));
  const assets = new Set((await (await db()).getAllKeys('assets')).map(String));
  const builtInMaterials = new Set([...floorList(), ...wallList()].filter((m) => !('custom' in m)).map((m) => m.id));
  const catalog = studio.catalog;
  const bpIds = new Set((await blueprintsRepo.list()).map((b) => b.id));
  return {
    installed: await loadInstalledPacks(),
    furniture: (id) => catalog.get(id),
    isBuiltIn: (id) => catalog.isBuiltIn(id),
    material: (id) => catalog.material(id),
    builtInMaterial: (id) => builtInMaterials.has(id),
    hasAsset: (id) => assets.has(id),
    usage: (id) => usage.get(id)?.rooms.length ?? 0,
    roomExists: (id) => roomIds.has(id),
    blueprintExists: (id) => bpIds.has(id),
    gameVersion: GAME_VERSION,
  };
}

interface Loaded { report: ImportReport; plan: PackPlan; ctx: PlanContext }

export function PackImportButton({ onInstalled, label = '匯入家具包' }: { onInstalled: (collectionId?: string) => void; label?: string }) {
  const [, studio] = useStudio();
  const [reading, setReading] = useState(false);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  const read = async (files: File[]) => {
    if (!files.length) return;
    setReading(true);
    try {
      const catalog = studio.catalog;
      const report = await readPack(await packFilesFrom(files), {
        builtIn: (id) => catalog.isBuiltIn(id),
        custom: (id) => !!catalog.get(id) && !catalog.isBuiltIn(id),
        material: (id) => !!catalog.material(id),
      });
      if (!report.items.length && !report.rooms.length && !report.blueprints.length) {
        await dialogs.alert(report.fileErrors[0]?.message ?? '沒有可以匯入的家具');
        return;
      }
      const ctx = await planContext(studio);
      setLoaded({ report, plan: await planPack(report, ctx), ctx });
    } catch (e) {
      console.error(e);
      void dialogs.alert(`讀取家具包失敗：${(e as Error).message}`);
    } finally {
      setReading(false);
    }
  };
  const pick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.zip,.json,application/zip,application/json,image/png,image/webp,image/jpeg';
    input.onchange = () => void read([...(input.files ?? [])]);
    input.click();
  };

  return (
    <>
      <IconButton icon={reading ? I.mdiLoading : I.mdiTrayArrowDown} label={label} disabled={reading} class={reading ? 'is-spin' : ''} onClick={pick} />
      {loaded && <PackImportSheet {...loaded} onClose={(done, collectionId) => { setLoaded(null); if (done) onInstalled(collectionId); }} />}
    </>
  );
}

function blobUrl(f: { path: string; data: Uint8Array } | undefined) {
  if (!f) return undefined;
  const ext = f.path.split('.').pop()!.toLowerCase();
  return URL.createObjectURL(new Blob([f.data as BlobPart], { type: EXT_TYPE[ext] ?? 'image/png' }));
}

/** The image shown for an item: its first direction (furniture) or its tile (floor / wallpaper). */
function previewFile(it: ImportItem) {
  const v = it.value;
  if (!v) return [...it.images.values()][0];
  if ('custom' in v) return it.images.get((v as CustomMaterial).assetId);
  const d = v as FurnitureDefinition;
  if (d.art.kind !== 'image') return undefined;
  const r = d.availableRotations.find((x) => d.art.kind === 'image' && d.art.views[x]?.assetId?.startsWith(FILE_PREFIX));
  return r === undefined ? undefined : it.images.get(d.art.views[r]!.assetId ?? '');
}

const STATUS: Record<PlanItem['status'], { icon: string; label: string }> = {
  new: { icon: I.mdiNewBox, label: '新家具' },
  same: { icon: I.mdiCheckAll, label: '已經有了，內容相同' },
  changed: { icon: I.mdiUpdate, label: '已經有了，這個版本有修改' },
  conflict: { icon: I.mdiAlertOutline, label: '和內建家具同 ID' },
  invalid: { icon: I.mdiCloseCircleOutline, label: '無法匯入' },
};
const ACTION: Record<ItemAction['kind'], string> = { skip: '略過', create: '新增', overwrite: '更新', version: '新版本', copy: '另存新家具' };

const mb = (n: number) => (n < 1024 * 1024 ? `${n ? Math.max(1, Math.round(n / 1024)) : 0} KB` : `${(n / 1048576).toFixed(1)} MB`);

function PackImportSheet({ report, plan, ctx, onClose }: Loaded & { onClose: (done: boolean, collectionId?: string) => void }) {
  const [, studio] = useStudio();
  const [choices, setChoices] = useState<PackChoices>(() => defaultChoices(plan));
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => { sheetRef.current?.focus({ preventScroll: true }); }, []);

  const urls = useMemo(() => report.items.map((it) => blobUrl(previewFile(it))), [report]);
  const coverUrl = useMemo(() => blobUrl(report.cover), [report]);
  const bpCovers = useMemo(() => report.blueprints.map((b) => blobUrl(b.cover)), [report]);
  useEffect(() => () => { for (const u of [...urls, ...bpCovers, coverUrl]) if (u) URL.revokeObjectURL(u); }, [urls, bpCovers, coverUrl]);

  const m = plan.manifest;
  const series = report.collections.find((c) => c.id === m?.collection?.id) ?? report.collections[0];
  const valid = plan.items.filter((p) => p.status !== 'invalid');
  const count = (pred: (p: PlanItem) => boolean) => valid.filter(pred).length;
  const material = (p: PlanItem) => report.items[p.index].value as CustomMaterial | undefined;
  const furnitureN = count((p) => p.kind === 'furniture');
  const floorsN = count((p) => p.kind === 'material' && material(p)?.kind === 'floor');
  const wallsN = count((p) => p.kind === 'material' && material(p)?.kind === 'wallpaper');
  const existing = plan.items.some((p) => p.status === 'changed' || p.status === 'conflict');
  const selectable = plan.items.filter((p) => p.status !== 'invalid' && p.status !== 'same');
  const allOn = selectable.every((p) => choices.items.has(p.index));
  const needs = plan.rooms.map((r) => roomNeeds(report, plan, choices, ctx, r.index));
  const bpNeeds = plan.blueprints.map((b) => blueprintNeeds(report, plan, choices, ctx, b.index));
  const bpOn = (i: number) => !!choices.blueprints?.has(i);
  const actions = plan.items.map((p) => itemAction(p, choices.items.has(p.index), choices.existing));
  const work = actions.filter((a) => a.kind !== 'skip').length + plan.rooms.filter((r) => choices.rooms.has(r.index)).length + plan.blueprints.filter((b) => bpOn(b.index) && !b.error && !bpNeeds[b.index].missing.length).length;
  const blocked = plan.rooms.some((r, i) => choices.rooms.has(r.index) && (needs[i].pick.length > 0 || needs[i].missing.length > 0))
    || plan.blueprints.some((b, i) => bpOn(b.index) && bpNeeds[i].pick.length > 0);

  const toggleItem = (i: number) => setChoices((c) => {
    const items = new Set(c.items);
    if (items.has(i)) items.delete(i); else items.add(i);
    return { ...c, items };
  });
  const toggleRoom = (i: number) => setChoices((c) => {
    const rooms = new Set(c.rooms);
    if (rooms.has(i)) rooms.delete(i); else rooms.add(i);
    return { ...c, rooms };
  });
  const toggleBlueprint = (i: number) => setChoices((c) => {
    const blueprints = new Set(c.blueprints);
    if (blueprints.has(i)) blueprints.delete(i); else blueprints.add(i);
    return { ...c, blueprints };
  });
  const toggleAll = () => setChoices((c) => ({ ...c, items: allOn ? new Set() : new Set(selectable.map((p) => p.index)) }));
  const addNeeds = (pick: number[]) => setChoices((c) => ({ ...c, items: new Set([...c.items, ...pick]) }));
  const setPolicy = (existing: ExistingPolicy) => setChoices((c) => ({ ...c, existing }));

  const run = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { LabHooks } = await import('../../lab/hooks');
      const catalog = studio.catalog;
      const res = await installPack(report, plan, choices, {
        catalog, plan: ctx,
        publishMaterial: (mat) => LabHooks.publishMaterial(catalog, mat),
        storeImage: async (f) => {
          const ext = f.path.split('.').pop()!.toLowerCase();
          const blob = new Blob([f.data as BlobPart], { type: EXT_TYPE[ext] ?? '' });
          return (await importImageFile(Object.assign(blob, { name: f.path }))).assetId;
        },
        roomExists: async (id) => !!(await roomsRepo.get(id)),
        putRoom: (r) => roomsRepo.put(r),
        putBlueprint: async (b) => { await blueprintsRepo.put(b); },
      });
      await studio.refreshRooms();
      const parts = [
        res.created && `新增 ${res.created} 件`, res.updated && `更新 ${res.updated} 件`, res.versions && `${res.versions} 件新版本`,
        res.copies && `另存 ${res.copies} 件`, res.rooms.length && `${res.rooms.length} 個房間`, res.blueprints.length && `${res.blueprints.length} 個藍圖`,
      ].filter(Boolean);
      if (res.failed.length) await dialogs.alert(`${parts.join('、') || '沒有匯入任何內容'}\n${res.failed.map((f) => `${f.name}：${f.message}`).join('\n')}`);
      else toast(parts.length ? `已匯入：${parts.join('、')}` : '沒有需要更新的內容');
      onClose(true, res.collectionId);
    } catch (e) {
      console.error(e);
      void dialogs.alert(`匯入失敗：${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !dialogs.isOpen() && !busy) { e.stopPropagation(); onClose(false); } };
  const hero = coverUrl ?? urls.find(Boolean);
  const stateTip = { new: '尚未安裝', upgrade: `更新：目前 v${plan.installed?.version}`, same: '已安裝同一版本', older: `比目前安裝的 v${plan.installed?.version} 舊`, loose: '' }[plan.state];

  return (
    <div class="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose(false)} onKeyDown={onKey}>
      <div class="sheet pack-sheet" role="dialog" aria-modal="true" aria-label="匯入家具包" tabIndex={-1} ref={sheetRef} style={{ '--series': series?.color ?? '#f4a7b9' }}>
        <div class="sheet-head">
          <h2 class="sheet-title">{m?.name ?? series?.name ?? '家具檔'}</h2>
          <div class="grow" />
          <IconButton icon={I.mdiClose} label="關閉" tone="ghost" disabled={busy} onClick={() => onClose(false)} />
        </div>
        <div class="sheet-body">
          <header class="pack-hero">
            <div class="pack-cover">{hero ? <img src={hero} alt="" draggable={false} /> : <Icon path={I.mdiPackageVariantClosed} size={56} />}</div>
            <div class="pack-hero-text">
              {series && series.name !== m?.name && <span class="series-sub">{series.subtitle ? `${series.subtitle}・` : ''}{series.name}</span>}
              {m?.description && <p class="series-desc">{m.description}</p>}
              <div class="series-meta">
                {m && (
                  <span class={`pack-ver is-${plan.state}`} data-tip={stateTip}>
                    {plan.state === 'upgrade' && <Icon path={I.mdiArrowUpBoldCircleOutline} size={15} />}
                    {plan.state === 'older' && <Icon path={I.mdiArrowDownBoldCircleOutline} size={15} />}
                    {plan.state === 'same' && <Icon path={I.mdiCheckAll} size={15} />}
                    v{m.version}
                  </span>
                )}
                {m?.creator && <span data-tip="創作者"><Icon path={I.mdiAccountOutline} size={16} />{m.creator}</span>}
                {m?.releasedAt && <span data-tip="發行日期"><Icon path={I.mdiCalendarOutline} size={16} />{m.releasedAt}</span>}
              </div>
              <div class="pack-stats">
                {furnitureN > 0 && <span data-tip="家具"><Icon path={I.mdiSofaOutline} size={16} />{furnitureN}</span>}
                {floorsN > 0 && <span data-tip="地板"><Icon path={I.mdiTextureBox} size={16} />{floorsN}</span>}
                {wallsN > 0 && <span data-tip="壁紙"><Icon path={I.mdiWallpaper} size={16} />{wallsN}</span>}
                {report.rooms.length > 0 && <span data-tip="示範房間"><Icon path={I.mdiHomeOutline} size={16} />{report.rooms.length}</span>}
                {report.blueprints.length > 0 && <span data-tip="藍圖"><Icon path={I.mdiLayersTripleOutline} size={16} />{report.blueprints.length}</span>}
                <span data-tip="預計增加的儲存空間"><Icon path={I.mdiDatabaseOutline} size={16} />{mb(plannedBytes(plan, choices) + plan.rooms.reduce((n, r) => n + (choices.rooms.has(r.index) ? JSON.stringify(report.rooms[r.index].room ?? '').length : 0), 0))}</span>
              </div>
            </div>
          </header>

          {(plan.gameTooOld || plan.missingDeps.length > 0 || plan.state === 'older' || report.fileErrors.length > 0 || report.ignored.length > 0) && (
            <ul class="pack-notes">
              {plan.gameTooOld && <li class="is-warn"><Icon path={I.mdiAlertOutline} size={18} />這個家具包是為遊戲 v{m!.gameVersion} 製作（目前 v{GAME_VERSION}），新欄位會被略過</li>}
              {plan.missingDeps.map((d) => (
                <li class="is-warn" key={d.id}><Icon path={I.mdiPuzzleOutline} size={18} />需要「{d.name ?? d.id}」{d.version ? ` v${d.version}` : ''}{d.have ? `（目前 v${d.have}）` : '（尚未安裝）'}</li>
              ))}
              {plan.state === 'older' && <li class="is-warn"><Icon path={I.mdiArrowDownBoldCircleOutline} size={18} />比已安裝的 v{plan.installed!.version} 舊</li>}
              {report.ignored.length > 0 && <li><Icon path={I.mdiFileAlertOutline} size={18} />略過 {report.ignored.length} 個不是家具素材的檔案</li>}
              {report.fileErrors.length > 0 && (
                <li class="is-error">
                  <button type="button" class="pack-note-btn" aria-expanded={showErrors} onClick={() => setShowErrors(!showErrors)}>
                    <Icon path={I.mdiAlertCircleOutline} size={18} />{report.fileErrors.length} 個檔案問題<Icon path={showErrors ? I.mdiChevronUp : I.mdiChevronDown} size={18} />
                  </button>
                  {showErrors && <ul>{report.fileErrors.map((e, i) => <li key={i}>{e.path ? `${e.path}：` : ''}{e.message}</li>)}</ul>}
                </li>
              )}
            </ul>
          )}

          {existing && (
            <Segmented label="已經有的家具" value={choices.existing} onChange={setPolicy} options={[
              { value: 'update', icon: I.mdiUpdate, label: '安全更新（已布置的家具改成新版本，不會消失）' },
              { value: 'skip', icon: I.mdiSkipNextOutline, label: '跳過已經有的' },
              { value: 'copy', icon: I.mdiContentDuplicate, label: '另存為新家具' },
            ]} />
          )}

          <section class="sheet-sec" aria-label="家具">
            <div class="sec-head">
              <button type="button" class={`import-check ${allOn ? 'is-on' : ''}`} role="checkbox" aria-checked={allOn} aria-label="全選" disabled={!selectable.length} onClick={toggleAll}>
                <Icon path={allOn && selectable.length ? I.mdiCheckboxMarked : I.mdiCheckboxBlankOutline} size={22} />
              </button>
              <Icon path={I.mdiSofaOutline} size={20} /><span class="sec-count">{actions.filter((a) => a.kind !== 'skip').length}/{plan.items.length}</span>
            </div>
            <div class="pack-items">
              {plan.items.map((p, i) => {
                const it = report.items[p.index];
                const a = actions[i];
                const fixed = p.status === 'invalid' || p.status === 'same';
                const on = choices.items.has(p.index) && !fixed;
                return (
                  <div class={`pack-item is-${p.status} ${on ? 'is-on' : ''}`} key={p.index}>
                    <button type="button" class="pack-item-main" role="checkbox" aria-checked={on} aria-label={p.name} disabled={fixed} onClick={() => toggleItem(p.index)}>
                      <span class="pack-thumb">{urls[i] ? <img src={urls[i]} alt="" draggable={false} /> : <Icon path={it.kind === 'material' ? I.mdiWallpaper : I.mdiSofaOutline} size={28} />}</span>
                      <span class="pack-item-text">
                        <b>{p.name}</b>
                        <span class="pack-item-tags">
                          <span class="pack-status" data-tip={STATUS[p.status].label}><Icon path={STATUS[p.status].icon} size={15} /></span>
                          {a.kind !== 'skip' && <span class={`pack-act is-${a.kind}`}>{ACTION[a.kind]}</span>}
                          {p.version && p.prevVersion && p.version !== p.prevVersion && <span class="pack-act">v{p.prevVersion}→v{p.version}</span>}
                        </span>
                      </span>
                      {!fixed && <span class={`pick-mark ${on ? 'is-on' : ''}`} aria-hidden="true"><Icon path={on ? I.mdiCheckboxMarked : I.mdiCheckboxBlankOutline} size={20} /></span>}
                    </button>
                    {p.status === 'invalid' && <ul class="pack-detail is-error">{it.issues.filter((x) => x.level === 'error').slice(0, 3).map((x, k) => <li key={k}>{formatIssue(x)}</li>)}</ul>}
                    {p.structural.length > 0 && a.kind !== 'skip' && (
                      <ul class="pack-detail is-warn"><li>{p.structural.map((x) => x.text).join('、')}{p.usedIn ? `（${p.usedIn} 個房間在使用）` : ''}</li></ul>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {plan.removed.length > 0 && (
            <section class="sheet-sec" aria-label="新版本不再包含">
              <div class="sec-head" data-tip="新版本不再包含，保留在你的收藏和房間裡"><Icon path={I.mdiMinusCircleOutline} size={20} /><span class="sec-count">{plan.removed.length}</span></div>
              <div class="chip-row">{plan.removed.map((r) => <span class="chip is-fixed" key={r.packId}>{r.name}</span>)}</div>
            </section>
          )}

          {plan.rooms.length > 0 && (
            <section class="sheet-sec" aria-label="示範房間">
              <div class="sec-head"><Icon path={I.mdiHomeOutline} size={20} /><span class="sec-count">{plan.rooms.filter((r) => choices.rooms.has(r.index)).length}/{plan.rooms.length}</span></div>
              {plan.rooms.map((r, i) => {
                const on = choices.rooms.has(r.index);
                const n = needs[i];
                const room = report.rooms[r.index].room;
                const disabled = !!r.error || n.missing.length > 0;
                return (
                  <div class={`pack-room ${on ? 'is-on' : ''}`} key={r.index}>
                    <button type="button" class={`import-check ${on && !disabled ? 'is-on' : ''}`} role="checkbox" aria-checked={on && !disabled} aria-label={r.name} disabled={disabled} onClick={() => toggleRoom(r.index)}>
                      <Icon path={disabled ? I.mdiCloseCircleOutline : on ? I.mdiCheckboxMarked : I.mdiCheckboxBlankOutline} size={22} />
                    </button>
                    <div class="pack-room-main">
                      <b>{r.name}</b>
                      <span class="pack-item-tags">
                        {room && <span data-tip="房間大小">{room.size.w}×{room.size.d}</span>}
                        {room && <span data-tip="家具數量"><Icon path={I.mdiSofaOutline} size={14} />{room.furnitureInstances.length}</span>}
                        {r.installed && <span class="pack-act" data-tip="這個世界已經有這個房間，再匯入會多一個房間">已經有了</span>}
                      </span>
                      {r.error && <ul class="pack-detail is-error"><li>{r.error}</li></ul>}
                      {n.missing.length > 0 && <ul class="pack-detail is-error"><li>缺少 {n.missing.length} 件家具或地板：{n.missing.slice(0, 4).join('、')}</li></ul>}
                      {on && n.pick.length > 0 && (
                        <div class="pack-detail is-warn">
                          <span>還需要 {n.pick.length} 件沒有勾選的家具</span>
                          <TextButton onClick={() => addNeeds(n.pick)}><Icon path={I.mdiPlusCircleOutline} size={16} />一併匯入</TextButton>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {plan.blueprints.length > 0 && (
            <section class="sheet-sec" aria-label="藍圖">
              <div class="sec-head"><Icon path={I.mdiLayersTripleOutline} size={20} /><span class="sec-count">{plan.blueprints.filter((b) => bpOn(b.index)).length}/{plan.blueprints.length}</span></div>
              {plan.blueprints.map((b, i) => {
                const on = bpOn(b.index);
                const n = bpNeeds[i];
                const src = report.blueprints[b.index];
                const disabled = !!b.error || n.missing.length > 0;
                return (
                  <div class={`pack-room ${on ? 'is-on' : ''}`} key={b.index}>
                    <button type="button" class={`import-check ${on && !disabled ? 'is-on' : ''}`} role="checkbox" aria-checked={on && !disabled} aria-label={b.name} disabled={disabled} onClick={() => toggleBlueprint(b.index)}>
                      <Icon path={disabled ? I.mdiCloseCircleOutline : on ? I.mdiCheckboxMarked : I.mdiCheckboxBlankOutline} size={22} />
                    </button>
                    {bpCovers[b.index] && <img class="pack-bp-cover" src={bpCovers[b.index]} alt="" draggable={false} />}
                    <div class="pack-room-main">
                      <b>{b.name}</b>
                      <span class="pack-item-tags">
                        {src.value && <span data-tip="家具數量"><Icon path={I.mdiSofaOutline} size={14} />{src.value.items.length}</span>}
                        {src.value && <span data-tip="大小（寬×深×高）">{sizeText(src.value.bounds)}</span>}
                        {b.installed && <span class="pack-act" data-tip="這個世界已經有這個藍圖，再匯入會多一個">已經有了</span>}
                      </span>
                      {b.error && <ul class="pack-detail is-error"><li>{b.error}</li></ul>}
                      {n.missing.length > 0 && <ul class="pack-detail is-error"><li>缺少 {n.missing.length} 件家具：{n.missing.slice(0, 4).join('、')}</li></ul>}
                      {on && n.pick.length > 0 && (
                        <div class="pack-detail is-warn">
                          <span>還需要 {n.pick.length} 件沒有勾選的家具</span>
                          <TextButton onClick={() => addNeeds(n.pick)}><Icon path={I.mdiPlusCircleOutline} size={16} />一併匯入</TextButton>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          )}
        </div>
        <div class="sheet-foot pack-foot">
          <TextButton disabled={busy} onClick={() => onClose(false)}>取消</TextButton>
          <TextButton tone="accent" disabled={busy || !work || blocked} onClick={run}>
            <span class={`btn-glyph ${busy ? 'is-spin' : ''}`}><Icon path={busy ? I.mdiLoading : I.mdiTrayArrowDown} size={18} /></span>匯入 {work || ''}
          </TextButton>
        </div>
      </div>
    </div>
  );
}
