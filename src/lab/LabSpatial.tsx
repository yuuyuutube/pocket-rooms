/**
 * STAGE 3.2 panels: collision volumes, placement rules, surfaces (with test objects) and variants.
 * Every edit is plain definition data; the preview and the test room use the real engine rules.
 */
import { useEffect, useState } from 'preact/hooks';
import type { FurnitureDefinition, LocalBox, PlacementMode, Rotation, SurfaceDef, VariantDef } from '../model/types';
import { Icon, IconButton, Segmented, Toggle } from '../ui/components/controls';
import { dialogs, toast } from '../ui/components/overlays';
import * as I from '@mdi/js';
import { Chip, ColorField, Group, NumField, Row, TagChips, TextField } from './fields';
import { newVariant, snapHeight } from './draft';
import { ENGINE } from '../engine/config';
import {
  DEFAULT_ACCEPTS, STACK_TAGS, clampRect, modesOf, newSurface, setModes, setPlacementType, setVolumes, shelfVolumes,
  surfaceProblems, syncWalkable, tableVolumes, updateSurface, volumesOf, type PlacementKind,
} from './spatial';
import type { PanelProps } from './LabPanels';

type P = PanelProps & { def: FurnitureDefinition };

const STEP_TEXT = (s: number) => (s === 1 ? '1' : s === 0.5 ? '½' : s === 0.25 ? '¼' : '⅛');

/** Height snap shared by the panels of one lab session. */
let heightStep = 0.125;
function useHeightStep(): [number, (v: number) => void] {
  const [v, setV] = useState(heightStep);
  return [v, (x) => { heightStep = x; setV(x); }];
}

function HeightSnap({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <Segmented label="高度吸附" value={value} onChange={onChange}
      options={ENGINE.zSnapOptions.map((s) => ({ value: s, text: STEP_TEXT(s), label: `以 ${s} 為單位` }))} />
  );
}

// ---------------------------------------------------------------- collision
export function CollisionPanel({ def, updateDef, view, setView, activeVolume = 0, setActiveVolume }: P) {
  const [step, setStep] = useHeightStep();
  useEffect(() => { if (!view.collision) setView({ ...view, collision: true }); }, []);
  const boxes = volumesOf(def);
  const i = Math.min(activeVolume, boxes.length - 1);
  const b = boxes[i];
  const custom = !!def.collisionVolumes?.length;
  const write = (next: LocalBox[], sel = i) => { updateDef((d) => setVolumes(d, next)); setActiveVolume(Math.max(0, Math.min(sel, next.length - 1))); };
  const setBox = (patch: Partial<LocalBox>) => write(boxes.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const problems = surfaceProblems(def);
  const xyStep = 1 / 16;
  return (
    <>
      <Group title="碰撞方式" icon={I.mdiCubeOutline}>
        <Segmented label="碰撞方式" value={def.collisionType} onChange={(t) => updateDef((d) => ({ ...d, collisionType: t }))}
          options={[
            { value: 'solid', icon: I.mdiCube, label: '實體：會擋住其他家具' },
            { value: 'rug', icon: I.mdiRug, label: '地毯層：只和地毯互相碰撞' },
            { value: 'none', icon: I.mdiGhostOutline, label: '不碰撞' },
          ]} />
      </Group>
      {def.collisionType !== 'none' && (
        <>
          <Group title="碰撞體" icon={I.mdiCubeScan}>
            <div class="lab-list-row" role="listbox" aria-label="碰撞體">
              {boxes.map((_, k) => (
                <button type="button" role="option" aria-selected={k === i} class={`chip lab-idx ${k === i ? 'is-on' : ''}`} onClick={() => setActiveVolume(k)}>{k + 1}</button>
              ))}
              <IconButton size="sm" icon={I.mdiPlus} label="新增碰撞體" disabled={boxes.length >= 16} onClick={() => write([...boxes, { ...b, z0: Math.min(b.z1, def.height - 0.125), z1: def.height }], boxes.length)} />
              <IconButton size="sm" icon={I.mdiContentDuplicate} label="複製這個碰撞體" disabled={boxes.length >= 16} onClick={() => write([...boxes, { ...b }], boxes.length)} />
              <IconButton size="sm" icon={I.mdiDeleteOutline} label="刪除這個碰撞體" tone="danger" disabled={boxes.length <= 1} onClick={() => write(boxes.filter((_, k) => k !== i), i - 1)} />
            </div>
            <Row>
              <Chip on={!custom} icon={I.mdiCubeOutline} label="整個占地 × 高度" onClick={() => write([])}>整體</Chip>
              <Chip on={false} icon={I.mdiTableFurniture} label="桌面 + 四隻桌腳" onClick={() => write(tableVolumes(def), 0)}>桌子</Chip>
              <Chip on={false} icon={I.mdiBookshelf} label="每個承載面一片層板 + 背板與側板，層板上方保持淨空" onClick={() => write(shelfVolumes(def), 0)}>層架</Chip>
            </Row>
            <HeightSnap value={step} onChange={setStep} />
            <div class="lab-grid2">
              <NumField label="x" value={b.x0} step={xyStep} min={0} max={def.footprint.w} suffix="格" onChange={(v) => setBox({ x0: v, x1: v + (b.x1 - b.x0) })} />
              <NumField label="寬" value={round(b.x1 - b.x0)} step={xyStep} min={xyStep} max={def.footprint.w} suffix="格" onChange={(v) => setBox({ x1: b.x0 + v })} />
              <NumField label="y" value={b.y0} step={xyStep} min={0} max={def.footprint.d} suffix="格" onChange={(v) => setBox({ y0: v, y1: v + (b.y1 - b.y0) })} />
              <NumField label="深" value={round(b.y1 - b.y0)} step={xyStep} min={xyStep} max={def.footprint.d} suffix="格" onChange={(v) => setBox({ y1: b.y0 + v })} />
              <NumField label="z" value={b.z0} step={step} min={0} max={def.height} onChange={(v) => { const z0 = snapHeight(v, step); setBox({ z0, z1: z0 + (b.z1 - b.z0) }); }} />
              <NumField label="高" value={round(b.z1 - b.z0)} step={step} min={step} max={def.height} onChange={(v) => setBox({ z1: b.z0 + Math.max(step, snapHeight(v, step)) })} />
            </div>
            {def.art.kind === 'part' && <p class="lab-hint">改變積木尺寸時，碰撞體會重設為整體。</p>}
          </Group>
          {problems.length > 0 && (
            <Group title="承載面檢查" icon={I.mdiAlertOutline}>
              {problems.map((pr) => (
                <div class="lab-note"><Icon path={I.mdiAlertOutline} size={16} />
                  <span>{surfaceName(def, pr.surfaceId)}：{pr.kind === 'inside' ? '在碰撞體內部，積木放不上去' : '上方空間不到 ¼'}</span>
                </div>
              ))}
              <Row><Chip on={false} icon={I.mdiBookshelf} onClick={() => write(shelfVolumes(def), 0)}>改用層架碰撞</Chip></Row>
            </Group>
          )}
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------- placement
export function PlacementPanel({ def, updateDef, view, setView }: P) {
  const modes = modesOf(def);
  const t = def.placementType;
  const toggle = (m: PlacementMode) => {
    const next = modes.includes(m) ? modes.filter((x) => x !== m) : [...modes, m];
    if (!next.length) return;
    updateDef((d) => setModes(d, next));
  };
  return (
    <>
      <Group title="擺放位置" icon={I.mdiFloorPlan}>
        <Segmented label="擺放位置" value={t} onChange={(v: PlacementKind) => updateDef((d) => setPlacementType(d, v))}
          options={[
            { value: 'floor', icon: I.mdiSofaOutline, label: '一般家具' },
            { value: 'wall', icon: I.mdiWall, label: '掛在牆上' },
            { value: 'rug', icon: I.mdiRug, label: '地毯與地面裝飾（可以和家具重疊）' },
          ]} />
      </Group>
      {t === 'floor' && (
        <Group title="允許的放法" icon={I.mdiCursorMove}>
          <Row>
            <Chip on={modes.includes('ground')} icon={I.mdiFloorPlan} onClick={() => toggle('ground')} label="放在地板或可站立的平台">地面</Chip>
            <Chip on={modes.includes('surface')} icon={I.mdiTableFurniture} onClick={() => toggle('surface')} label="放在其他家具的承載面，跟著家具移動">家具上</Chip>
            <Chip on={modes.includes('spatial')} icon={I.mdiCloudOutline} onClick={() => toggle('spatial')} label="自由設定高度，可以懸空">懸空</Chip>
          </Row>
          {modes.includes('spatial') && modes.length > 1 && <p class="lab-hint">開啟懸空時，放置時依高度設定擺放，不會附著在家具上。</p>}
          {modes.includes('surface') && (
            <TagChips label="可以放在哪些承載面（stackTags）" value={def.stackTags} presets={STACK_TAGS} onChange={(v) => updateDef((d) => ({ ...d, stackTags: v }))} />
          )}
          {modes.includes('spatial') && (
            <NumField label="預覽高度" icon={I.mdiArrowUpDown} value={view.elevation} step={0.25} min={0} max={ENGINE.maxBuildHeight - def.height} onChange={(v) => setView({ ...view, elevation: snapHeight(v) })} />
          )}
        </Group>
      )}
      {t === 'wall' && (
        <Group title="牆面" icon={I.mdiWall}>
          <NumField label="預設離地" value={def.wallElevation ?? 1.25} step={0.125} min={0} max={6} suffix="單位" onChange={(v) => updateDef((d) => ({ ...d, wallElevation: snapHeight(v) }))} />
          <p class="lab-hint">方向 0 掛右牆、方向 1 掛左牆。</p>
        </Group>
      )}
    </>
  );
}

// ---------------------------------------------------------------- surfaces
export const TEST_OBJECTS: Array<{ id: string; icon: string; name: string }> = [
  { id: 'mfr-coffee-cup', icon: I.mdiCoffeeOutline, name: '咖啡杯' },
  { id: 'mfr-vase', icon: I.mdiFlowerOutline, name: '花瓶' },
  { id: 'mfr-book', icon: I.mdiBookOpenPageVariantOutline, name: '書本' },
  { id: 'mfr-plush-bear', icon: I.mdiTeddyBear, name: '玩偶' },
  { id: 'blk-half', icon: I.mdiCubeOutline, name: '小方塊' },
];

const surfaceName = (def: FurnitureDefinition, id: string) => def.surfaces.find((s) => s.id === id)?.name ?? id;

export function SurfacesPanel({ studio, def, updateDef, activeSurface, setActiveSurface, tests, setTests, view, setView }: P) {
  const [step, setStep] = useHeightStep();
  useEffect(() => { if (!view.surfaces) setView({ ...view, surfaces: true }); }, []);
  const cur = def.surfaces.find((s) => s.id === activeSurface) ?? def.surfaces[0];
  useEffect(() => { if (cur && cur.id !== activeSurface) setActiveSurface(cur.id); }, [cur?.id]);
  const set = (fn: (s: SurfaceDef) => SurfaceDef) => cur && updateDef((d) => syncWalkable(updateSurface(d, cur.id, fn)));
  const add = () => {
    if (def.surfaces.length >= 16) return;
    const top = Math.max(0, ...def.surfaces.map((s) => s.z));
    const s = newSurface(def, def.surfaces.length ? Math.max(0.125, top / 2) : def.height);
    updateDef((d) => syncWalkable({ ...d, surfaces: [...d.surfaces, s] }));
    setActiveSurface(s.id);
  };
  const remove = async () => {
    if (!cur) return;
    const ok = await dialogs.confirm({ message: `刪除承載面「${cur.name ?? cur.id}」？房間裡放在這個面上的物件會移到家具頂端`, ok: '刪除', danger: true });
    if (!ok) return;
    updateDef((d) => syncWalkable({ ...d, surfaces: d.surfaces.filter((s) => s.id !== cur.id) }));
    setTests(tests.filter((t) => t.surfaceId !== cur.id));
  };
  const addTest = (id: string) => {
    if (!cur) return toast('先新增承載面');
    const td = studio.catalog.get(id);
    if (!td) return;
    const half = { w: td.footprint.w / 2, d: td.footprint.d / 2 };
    const spread = tests.filter((t) => t.surfaceId === cur.id).length;
    const cx = Math.min(cur.rect.x1 - half.w, Math.max(cur.rect.x0 + half.w, cur.rect.x0 + (cur.rect.x1 - cur.rect.x0) * (0.3 + 0.2 * (spread % 3))));
    const cy = Math.min(cur.rect.y1 - half.d, Math.max(cur.rect.y0 + half.d, (cur.rect.y0 + cur.rect.y1) / 2));
    if (cur.rect.x1 - cur.rect.x0 < td.footprint.w || cur.rect.y1 - cur.rect.y0 < td.footprint.d) toast(`承載面比${TEST_OBJECTS.find((x) => x.id === id)?.name}小`);
    setTests([...tests, { surfaceId: cur.id, defId: id, x: round(cx), y: round(cy) }]);
  };
  const problems = surfaceProblems(def);
  const xy = 1 / 16;
  return (
    <>
      <Group title="承載面" icon={I.mdiLayersTripleOutline}>
        <div class="lab-list-row" role="listbox" aria-label="承載面">
          {[...def.surfaces].sort((a, b) => b.z - a.z).map((s) => (
            <button type="button" role="option" aria-selected={s.id === cur?.id} class={`chip ${s.id === cur?.id ? 'is-on' : ''} ${s.enabled === false ? 'is-off' : ''}`} onClick={() => setActiveSurface(s.id)}>
              {s.name ?? s.id}<span class="lab-chip-sub">{round(s.z)}</span>
            </button>
          ))}
          <IconButton size="sm" icon={I.mdiPlus} label="新增承載面" disabled={def.surfaces.length >= 16} onClick={add} />
        </div>
        {!cur && <p class="lab-hint">沒有承載面：這件家具上不能放東西。</p>}
      </Group>
      {cur && (
        <>
          <Group title={cur.name ?? cur.id} icon={I.mdiSquareEditOutline}>
            <Row>
              <TextField label="名稱" value={cur.name ?? ''} max={30} onChange={(v) => set((s) => ({ ...s, name: v || undefined }))} />
              <IconButton size="sm" icon={I.mdiDeleteOutline} label="刪除承載面" tone="danger" onClick={remove} />
            </Row>
            <Row>
              <Toggle on={cur.enabled !== false} icon={I.mdiCheckboxMarkedCircleOutline} label="啟用（關閉後不能再放新物件）" onChange={(on) => set((s) => { const n = { ...s }; if (on) delete n.enabled; else n.enabled = false; return n; })} />
              <Segmented label="接受" value={cur.kind ?? 'items'} onChange={(k) => set((s) => { const n = { ...s }; if (k === 'ground') n.kind = 'ground'; else delete n.kind; return n; })}
                options={[
                  { value: 'items', icon: I.mdiCoffeeOutline, label: '小物（依標籤）' },
                  { value: 'ground', icon: I.mdiFloorPlan, label: '當作地面：可以放一般家具' },
                ]} />
            </Row>
            <HeightSnap value={step} onChange={setStep} />
            <Row>
              <NumField label="高度 z" value={cur.z} step={step} min={0} max={def.height} onChange={(v) => set((s) => ({ ...s, z: Math.min(def.height, snapHeight(v, step)) }))} />
              <IconButton size="sm" icon={I.mdiFormatVerticalAlignTop} label="對齊家具頂端" onClick={() => set((s) => ({ ...s, z: def.height }))} />
            </Row>
            <div class="lab-grid2">
              <NumField label="x" value={cur.rect.x0} step={xy} min={0} max={def.footprint.w} suffix="格" onChange={(v) => set((s) => ({ ...s, rect: clampRect(def, { ...s.rect, x0: v, x1: v + (s.rect.x1 - s.rect.x0) }) }))} />
              <NumField label="y" value={cur.rect.y0} step={xy} min={0} max={def.footprint.d} suffix="格" onChange={(v) => set((s) => ({ ...s, rect: clampRect(def, { ...s.rect, y0: v, y1: v + (s.rect.y1 - s.rect.y0) }) }))} />
              <NumField label="寬" value={round(cur.rect.x1 - cur.rect.x0)} step={xy} min={xy} max={def.footprint.w} suffix="格" onChange={(v) => set((s) => ({ ...s, rect: clampRect(def, { ...s.rect, x1: s.rect.x0 + v }) }))} />
              <NumField label="深" value={round(cur.rect.y1 - cur.rect.y0)} step={xy} min={xy} max={def.footprint.d} suffix="格" onChange={(v) => set((s) => ({ ...s, rect: clampRect(def, { ...s.rect, y1: s.rect.y0 + v }) }))} />
            </div>
            <Row>
              <Chip on={false} icon={I.mdiArrowExpandAll} onClick={() => set((s) => ({ ...s, rect: { x0: 0, y0: 0, x1: def.footprint.w, y1: def.footprint.d } }))}>整個占地</Chip>
            </Row>
            {(cur.kind ?? 'items') === 'items' && (
              <TagChips label="可以放的物件（accepts）" value={cur.accepts} presets={STACK_TAGS} onChange={(v) => set((s) => ({ ...s, accepts: v }))} />
            )}
            {(cur.kind ?? 'items') === 'items' && !cur.accepts.length && (
              <Row><Chip on={false} onClick={() => set((s) => ({ ...s, accepts: [...DEFAULT_ACCEPTS] }))}>使用預設標籤</Chip></Row>
            )}
            {problems.filter((p) => p.surfaceId === cur.id).map((p) => (
              <div class="lab-note"><Icon path={I.mdiAlertOutline} size={16} /><span>{p.kind === 'inside' ? '在碰撞體內部，積木放不上去（碰撞分頁可改用層架碰撞）' : '上方空間不到 ¼'}</span></div>
            ))}
          </Group>
          <Group title="測試物件" icon={I.mdiCoffeeOutline}>
            <Row>
              {TEST_OBJECTS.map((o) => <IconButton size="sm" icon={o.icon} label={`在「${cur.name ?? cur.id}」放${o.name}`} onClick={() => addTest(o.id)} />)}
              <IconButton size="sm" icon={I.mdiBroom} label="清除測試物件" disabled={!tests.length} onClick={() => setTests([])} />
            </Row>
            <p class="lab-hint">在預覽拖曳承載面或測試物件調整位置。測試物件不會被儲存。</p>
          </Group>
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------- variants
export function VariantsPanel({ def, updateDef, variant, setVariant }: P) {
  const list = def.variants;
  const cur = list.find((v) => v.id === variant) ?? list[0];
  const image = def.art.kind === 'image';
  const part = def.art.kind === 'part';
  const setCur = (fn: (v: VariantDef) => VariantDef) => cur && updateDef((d) => ({ ...d, variants: d.variants.map((v) => (v.id === cur.id ? fn(v) : v)) }));
  const add = (copy?: VariantDef) => {
    if (list.length >= 24) return;
    const v = newVariant(def);
    const n: VariantDef = copy
      ? { ...JSON.parse(JSON.stringify(copy)), id: v.id, name: `${copy.name ?? copy.id} 2`.slice(0, 30) }
      : { ...v, params: part ? { c: '#f4a7b9', a: '1' } : {}, swatch: part ? '#f4a7b9' : v.swatch };
    updateDef((d) => ({ ...d, variants: [...d.variants, n] }));
    setVariant(n.id);
  };
  const remove = async () => {
    if (!cur) return;
    const ok = await dialogs.confirm({ message: `刪除變體「${cur.name ?? cur.id}」？房間裡使用這個變體的家具會改用預設變體`, ok: '刪除', danger: true });
    if (!ok) return;
    updateDef((d) => ({ ...d, variants: d.variants.filter((v) => v.id !== cur.id) }));
    setVariant(undefined);
  };
  const makeDefault = () => cur && updateDef((d) => ({ ...d, variants: [cur, ...d.variants.filter((v) => v.id !== cur.id)] }));
  const ownImages = async (on: boolean) => {
    if (!cur || def.art.kind !== 'image') return;
    if (on) {
      const views = JSON.parse(JSON.stringify(def.art.views));
      setCur((v) => ({ ...v, views }));
    } else {
      const ok = await dialogs.confirm({ message: '改回共用原本的圖片？這個變體自己的圖片設定會移除', ok: '共用', danger: true });
      if (ok) setCur((v) => { const n = { ...v }; delete n.views; return n; });
    }
  };
  return (
    <>
      <Group title="變體" icon={I.mdiPaletteSwatchOutline}>
        <div class="lab-list-row" role="listbox" aria-label="變體">
          {list.map((v, k) => (
            <button type="button" role="option" aria-selected={v.id === cur?.id} class={`chip lab-variant ${v.id === cur?.id ? 'is-on' : ''}`} onClick={() => setVariant(v.id)}>
              <span class="chip-dot" style={{ background: v.swatch }} />
              {v.name ?? v.id}
              {k === 0 && <Icon path={I.mdiStar} size={14} />}
            </button>
          ))}
          <IconButton size="sm" icon={I.mdiPlus} label="新增變體" disabled={list.length >= 24} onClick={() => add()} />
        </div>
        {!list.length && <p class="lab-hint">{image ? '新增變體後，可以為每個配色匯入自己的圖片。' : '沒有變體。'}</p>}
        <p class="lab-hint">變體共用占地、碰撞與承載面；尺寸或結構不同時請另建家具。</p>
      </Group>
      {cur && (
        <Group title={cur.name ?? cur.id} icon={I.mdiPaletteOutline}>
          <Row>
            <TextField label="名稱" value={cur.name ?? ''} max={30} onChange={(v) => setCur((x) => ({ ...x, name: v || undefined }))} />
          </Row>
          <Row>
            <ColorField label="預覽色" value={cur.swatch.slice(0, 7)} onChange={(c) => setCur((x) => ({ ...x, swatch: c }))} />
            {part && <ColorField label="積木顏色" value={(cur.params.c ?? '#6db9de').slice(0, 7)} onChange={(c) => setCur((x) => ({ ...x, swatch: c, params: { ...x.params, c } }))} />}
          </Row>
          {part && (
            <NumField label="不透明度" icon={I.mdiCircleOpacity} value={Number(cur.params.a ?? 1)} step={0.05} min={0.1} max={1}
              onChange={(a) => setCur((x) => ({ ...x, params: { ...x.params, a: String(Math.round(a * 100) / 100) } }))} />
          )}
          {image && (
            <Row>
              <Toggle on={!!cur.views} icon={I.mdiImageMultipleOutline} label="使用這個變體自己的圖片（複製目前的方向設定）" onChange={(on) => void ownImages(on)} />
              {cur.views && <span class="lab-hint">在「圖片與方向」分頁匯入這個變體的圖片。</span>}
            </Row>
          )}
          <Row>
            <IconButton size="sm" icon={I.mdiStarOutline} label="設為預設變體" disabled={list[0]?.id === cur.id} onClick={makeDefault} />
            <IconButton size="sm" icon={I.mdiContentDuplicate} label="複製這個變體" disabled={list.length >= 24} onClick={() => add(cur)} />
            <IconButton size="sm" icon={I.mdiDeleteOutline} label="刪除變體" tone="danger" onClick={remove} />
          </Row>
        </Group>
      )}
    </>
  );
}

// ---------------------------------------------------------------- reserved character fields (advanced)
export function CharacterGroup({ def, updateDef }: P) {
  return (
    <Group title="角色預留" icon={I.mdiHumanHandsup}>
      <Row>
        <Toggle on={!!def.standable} icon={I.mdiHumanMaleHeightVariant} label="未來角色可以站在承載面上" onChange={(on) => updateDef((d) => {
          const n = { ...d };
          if (on) { n.standable = true; return syncWalkable(n); }
          delete n.standable; delete n.walkableSurfaces; delete n.jumpable;
          return n;
        })} />
        <Toggle on={!!def.jumpable} icon={I.mdiDebugStepOver} label="未來角色可以跳上來" onChange={(on) => updateDef((d) => {
          const n = { ...d };
          if (on) n.jumpable = true; else delete n.jumpable;
          return n;
        })} />
      </Row>
    </Group>
  );
}

const round = (v: number) => Math.round(v * 1000) / 1000;
export type { Rotation };
