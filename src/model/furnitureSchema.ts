/**
 * Validation for furniture definitions and custom materials that come from the lab, JSON
 * imports or other AI agents. Shared by the browser and `npm run furniture:validate`, so it
 * must stay free of DOM / Pixi imports.
 *
 * Rules (docs/FURNITURE_SCHEMA.md):
 *  - never executes anything; unknown fields are dropped with a warning
 *  - explicit values are never overwritten; missing optional values get documented defaults
 *  - surfaces are never invented, missing rotations are never faked
 *  - every problem carries a path such as `surfaces[1].rect.x1`
 */
import { ENGINE } from '../engine/config';
import type {
  CategoryId, CollisionType, CustomMaterial, FurnitureAbility, FurnitureDefinition, FurnitureFunctionBinding, FurnitureLimits,
  ImageRecipe, ImageView, LocalBox, LocalRect, PlacementMode, PlacementType, Rotation, SurfaceDef, UsageLimit, VariantDef,
} from './types';
import { FURNITURE_SCHEMA_VERSION, SCHEMA_VERSION } from './types';

export interface Issue {
  level: 'error' | 'warn';
  path: string;
  message: string;
}

export interface CheckResult<T> {
  value?: T;
  issues: Issue[];
}

export const CATEGORIES: CategoryId[] = ['table', 'sofa', 'bed', 'storage', 'plant', 'light', 'food', 'appliance', 'small', 'wall', 'rug', 'block'];
const PLACEMENT_TYPES: PlacementType[] = ['floor', 'wall', 'rug'];
const PLACEMENT_MODES: PlacementMode[] = ['ground', 'surface', 'wall', 'spatial'];
const COLLISIONS: CollisionType[] = ['solid', 'rug', 'none'];
const ABILITIES: FurnitureAbility[] = ['decorative', 'animated', 'interactive', 'functional'];
const ROTS: Rotation[] = [0, 1, 2, 3];

export const ID_PATTERN = /^[A-Za-z0-9_\-.:]{1,80}$/;
const FUNCTION_ID = /^[a-z][a-z0-9_.-]{1,60}$/;
const COLOR = /^#[0-9a-fA-F]{3,8}$/;
/** Largest footprint side (tiles) and image side (px) accepted for user furniture. */
export const LIMITS = { footprint: 12, imageSide: 4096, maxVariants: 24, maxSurfaces: 16, maxVolumes: 16, maxTags: 24 };

const KNOWN_KEYS = new Set([
  'id', 'schemaVersion', 'name', 'category', 'collectionId', 'tags', 'description', 'art', 'footprint', 'height',
  'availableRotations', 'placementType', 'collisionType', 'stackTags', 'surfaces', 'variants', 'wallElevation',
  'placementModes', 'collisionVolumes', 'walkableSurfaces', 'standable', 'jumpable', 'animation', 'interactionPoints',
  'shadow', 'archived', 'creator', 'source', 'environmentTags', 'materialTags', 'abilities', 'functions', 'limits',
  'createdAt', 'updatedAt',
]);

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Rounds away float noise (0.1 + 0.2 = 0.30000000000000004) without changing intended values. */
export const clean = (v: number) => Math.round(v * 1e6) / 1e6;

class Ctx {
  issues: Issue[] = [];
  err(path: string, message: string) { this.issues.push({ level: 'error', path, message }); }
  warn(path: string, message: string) { this.issues.push({ level: 'warn', path, message }); }
  get failed() { return this.issues.some((i) => i.level === 'error'); }
}

function strList(c: Ctx, v: unknown, path: string, max = LIMITS.maxTags): string[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) { c.err(path, '必須是文字陣列'); return []; }
  const out: string[] = [];
  v.forEach((x, i) => {
    if (typeof x !== 'string' || !x.trim()) c.err(`${path}[${i}]`, '必須是非空文字');
    else out.push(x.trim().slice(0, 40));
  });
  if (out.length > max) c.warn(path, `最多 ${max} 個，其餘已忽略`);
  return [...new Set(out)].slice(0, max);
}

function rect(c: Ctx, v: unknown, path: string, w: number, d: number): LocalRect | undefined {
  if (!isObj(v)) { c.err(path, '需要 { x0, y0, x1, y1 }'); return undefined; }
  const r = { x0: v.x0, y0: v.y0, x1: v.x1, y1: v.y1 };
  for (const k of ['x0', 'y0', 'x1', 'y1'] as const) if (!isNum(r[k])) { c.err(`${path}.${k}`, '必須是數字'); return undefined; }
  const out = { x0: clean(r.x0 as number), y0: clean(r.y0 as number), x1: clean(r.x1 as number), y1: clean(r.y1 as number) };
  if (out.x1 <= out.x0) c.err(`${path}.x1`, 'x1 必須大於 x0');
  if (out.y1 <= out.y0) c.err(`${path}.y1`, 'y1 必須大於 y0');
  if (out.x0 < 0 || out.y0 < 0 || out.x1 > w + 1e-6 || out.y1 > d + 1e-6) c.err(path, `超出占地範圍 0–${w} × 0–${d}`);
  return out;
}

function recipe(c: Ctx, v: unknown, path: string): ImageRecipe | undefined {
  if (v === undefined) return undefined;
  if (!isObj(v) || typeof v.original !== 'string' || !isNum(v.w) || !isNum(v.h)) { c.warn(path, '圖片處理紀錄格式不正確，已忽略'); return undefined; }
  const out: ImageRecipe = { original: v.original, w: v.w, h: v.h };
  if (isObj(v.key) && typeof v.key.color === 'string' && COLOR.test(v.key.color) && isNum(v.key.tolerance)) out.key = { color: v.key.color, tolerance: Math.max(0, Math.min(255, v.key.tolerance)) };
  if (v.flipX === true) out.flipX = true;
  if (isObj(v.crop) && isNum(v.crop.x) && isNum(v.crop.y) && isNum(v.crop.w) && isNum(v.crop.h)) out.crop = { x: v.crop.x, y: v.crop.y, w: v.crop.w, h: v.crop.h };
  if (isNum(v.pad) && v.pad > 0) out.pad = Math.min(512, Math.round(v.pad));
  return out;
}

function views(c: Ctx, v: unknown, path: string, assets?: (id: string) => boolean): Partial<Record<Rotation, ImageView>> {
  const out: Partial<Record<Rotation, ImageView>> = {};
  if (!isObj(v)) { c.err(path, '需要 { "0": {...}, "1": {...} } 依方向的圖片設定'); return out; }
  for (const [key, raw] of Object.entries(v)) {
    const r = Number(key) as Rotation;
    const p = `${path}.${key}`;
    if (!ROTS.includes(r)) { c.err(p, '方向只能是 0、1、2、3'); continue; }
    if (!isObj(raw)) { c.err(p, '需要物件'); continue; }
    const view: Partial<ImageView> = {};
    if (raw.mirrorOf !== undefined) {
      if (!ROTS.includes(raw.mirrorOf as Rotation) || raw.mirrorOf === r) c.err(`${p}.mirrorOf`, '必須指向另一個方向 0–3');
      else view.mirrorOf = raw.mirrorOf as Rotation;
    } else if (typeof raw.assetId === 'string' && raw.assetId) {
      view.assetId = raw.assetId;
      if (assets && !assets(raw.assetId)) c.err(`${p}.assetId`, `找不到圖片素材 ${raw.assetId}`);
    } else {
      c.err(p, '需要 assetId（圖片）或 mirrorOf（鏡像另一方向）');
    }
    if (isObj(raw.anchor) && isNum(raw.anchor.x) && isNum(raw.anchor.y)) view.anchor = { x: raw.anchor.x, y: raw.anchor.y };
    else c.err(`${p}.anchor`, '需要 { x, y }：圖片上對準占地中心地面的像素');
    if (isNum(raw.scale) && raw.scale > 0 && raw.scale <= 8) view.scale = raw.scale;
    else c.err(`${p}.scale`, '需要 0–8 之間的正數（世界像素 / 圖片像素）');
    const src = recipe(c, raw.source, `${p}.source`);
    if (src) view.source = src;
    if (view.anchor && view.scale && (view.assetId || view.mirrorOf !== undefined)) out[r] = view as ImageView;
  }
  for (const [key, view] of Object.entries(out)) {
    if (view?.mirrorOf === undefined) continue;
    const base = out[view.mirrorOf];
    if (!base) c.err(`${path}.${key}.mirrorOf`, `鏡像來源方向 ${view.mirrorOf} 沒有圖片`);
    else if (base.mirrorOf !== undefined) c.err(`${path}.${key}.mirrorOf`, '鏡像來源本身不能也是鏡像');
  }
  return out;
}

function functions(c: Ctx, v: unknown, path: string): FurnitureFunctionBinding[] | undefined {
  if (v === undefined) return undefined;
  if (!Array.isArray(v)) { c.err(path, '必須是陣列'); return undefined; }
  const out: FurnitureFunctionBinding[] = [];
  v.forEach((raw, i) => {
    const p = `${path}[${i}]`;
    if (!isObj(raw) || typeof raw.functionId !== 'string' || !FUNCTION_ID.test(raw.functionId)) { c.err(`${p}.functionId`, '需要內建功能 ID，例如 room.bgm'); return; }
    const b: FurnitureFunctionBinding = { functionId: raw.functionId };
    if (raw.params !== undefined) {
      if (!isObj(raw.params)) c.err(`${p}.params`, '必須是物件');
      else {
        const params: Record<string, string | number | boolean> = {};
        for (const [k, x] of Object.entries(raw.params)) {
          // plain values only: functions are data for the trusted registry, never code
          if (typeof x === 'string') params[k] = x.slice(0, 200);
          else if (typeof x === 'boolean' || isNum(x)) params[k] = x;
          else c.err(`${p}.params.${k}`, '參數只接受文字、數字或布林值');
        }
        b.params = params;
      }
    }
    if (raw.trigger !== undefined) {
      if (['tap', 'place', 'always'].includes(raw.trigger as string)) b.trigger = raw.trigger as FurnitureFunctionBinding['trigger'];
      else c.err(`${p}.trigger`, '只能是 tap、place 或 always');
    }
    if (raw.scope !== undefined) {
      if (['instance', 'room', 'world'].includes(raw.scope as string)) b.scope = raw.scope as FurnitureFunctionBinding['scope'];
      else c.err(`${p}.scope`, '只能是 instance、room 或 world');
    }
    if (raw.onRemove !== undefined) {
      if (['stop', 'keep'].includes(raw.onRemove as string)) b.onRemove = raw.onRemove as FurnitureFunctionBinding['onRemove'];
      else c.err(`${p}.onRemove`, '只能是 stop 或 keep');
    }
    out.push(b);
  });
  return out;
}

function limitList(c: Ctx, v: unknown, path: string): UsageLimit[] | undefined {
  if (v === undefined) return undefined;
  if (!Array.isArray(v)) { c.err(path, '必須是陣列'); return undefined; }
  const out: UsageLimit[] = [];
  v.forEach((raw, i) => {
    const p = `${path}[${i}]`;
    if (!isObj(raw) || !['furniture', 'room', 'world', 'functionType'].includes(raw.scope as string)) { c.err(`${p}.scope`, '只能是 furniture、room、world 或 functionType'); return; }
    if (!isNum(raw.max) || raw.max < 1 || !Number.isInteger(raw.max)) { c.err(`${p}.max`, '需要 1 以上的整數'); return; }
    const l: UsageLimit = { scope: raw.scope as UsageLimit['scope'], max: raw.max };
    if (raw.scope === 'functionType') {
      if (typeof raw.functionId !== 'string' || !FUNCTION_ID.test(raw.functionId)) { c.err(`${p}.functionId`, 'functionType 限制需要 functionId'); return; }
      l.functionId = raw.functionId;
    }
    out.push(l);
  });
  return out;
}

export interface DefinitionOptions {
  /** Asset existence check (omit to skip). */
  assets?: (id: string) => boolean;
  now?: number;
}

/**
 * Validates and normalises a furniture definition. Returns `value` only when there is no error.
 */
export function checkFurnitureDefinition(raw: unknown, opts: DefinitionOptions = {}): CheckResult<FurnitureDefinition> {
  const c = new Ctx();
  const now = opts.now ?? Date.now();
  if (!isObj(raw)) { c.err('', '家具定義必須是 JSON 物件'); return { issues: c.issues }; }
  for (const k of Object.keys(raw)) if (!KNOWN_KEYS.has(k)) c.warn(k, '未知欄位，已忽略');

  // ---- identity
  const id = typeof raw.id === 'string' ? raw.id : '';
  if (!ID_PATTERN.test(id)) c.err('id', '需要 1–80 字的 ID（英數、_ - . :）');
  let schemaVersion = FURNITURE_SCHEMA_VERSION;
  if (raw.schemaVersion === undefined) c.warn('schemaVersion', `未填寫，視為 ${FURNITURE_SCHEMA_VERSION}`);
  else if (!isNum(raw.schemaVersion) || !Number.isInteger(raw.schemaVersion) || raw.schemaVersion < SCHEMA_VERSION) c.err('schemaVersion', '必須是正整數');
  else if (raw.schemaVersion > FURNITURE_SCHEMA_VERSION) c.err('schemaVersion', `不支援的資料版本 ${raw.schemaVersion}（目前支援到 ${FURNITURE_SCHEMA_VERSION}）`);
  else schemaVersion = raw.schemaVersion;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 40) : '';
  if (!name) c.err('name', '需要名稱');
  const category = raw.category as CategoryId;
  if (!CATEGORIES.includes(category)) c.err('category', `必須是 ${CATEGORIES.join(' / ')}`);
  const collectionId = typeof raw.collectionId === 'string' && ID_PATTERN.test(raw.collectionId) ? raw.collectionId : 'user';
  if (raw.collectionId !== undefined && collectionId !== raw.collectionId) c.err('collectionId', '系列 ID 格式不正確');

  // ---- size
  const fp = isObj(raw.footprint) ? raw.footprint : undefined;
  let w = 1, d = 1;
  if (!fp || !isNum(fp.w) || !isNum(fp.d)) c.err('footprint', '需要 { w, d }（格數）');
  else {
    w = clean(fp.w); d = clean(fp.d);
    for (const [k, v] of [['w', w], ['d', d]] as const) {
      if (v <= 0 || v > LIMITS.footprint) c.err(`footprint.${k}`, `必須在 0–${LIMITS.footprint} 格之間`);
      else if (Math.abs(v / ENGINE.subGrid - Math.round(v / ENGINE.subGrid)) > 1e-6) c.err(`footprint.${k}`, `必須是 ${ENGINE.subGrid} 的倍數`);
    }
  }
  const height = isNum(raw.height) ? clean(raw.height) : NaN;
  if (!(height > 0 && height <= ENGINE.maxBuildHeight)) c.err('height', `需要 0–${ENGINE.maxBuildHeight} 之間的高度`);

  // ---- placement
  let placementType = raw.placementType as PlacementType;
  if (raw.placementType === undefined) {
    placementType = category === 'rug' ? 'rug' : category === 'wall' ? 'wall' : 'floor';
    c.warn('placementType', `未填寫，依分類視為 ${placementType}`);
  } else if (!PLACEMENT_TYPES.includes(placementType)) c.err('placementType', '只能是 floor、wall 或 rug');
  let collisionType = raw.collisionType as CollisionType;
  if (raw.collisionType === undefined) collisionType = placementType === 'rug' ? 'rug' : 'solid';
  else if (!COLLISIONS.includes(collisionType)) c.err('collisionType', '只能是 solid、rug 或 none');
  const stackTags = strList(c, raw.stackTags, 'stackTags');
  let placementModes: PlacementMode[] | undefined;
  if (raw.placementModes !== undefined) {
    if (!Array.isArray(raw.placementModes) || !raw.placementModes.length) c.err('placementModes', '需要非空陣列');
    else {
      placementModes = [];
      raw.placementModes.forEach((m, i) => {
        if (!PLACEMENT_MODES.includes(m as PlacementMode)) c.err(`placementModes[${i}]`, '只能是 ground、surface、wall、spatial');
        else if (!placementModes!.includes(m as PlacementMode)) placementModes!.push(m as PlacementMode);
      });
      if (placementModes.includes('wall') && placementType !== 'wall') c.err('placementModes', 'wall 模式需要 placementType = "wall"');
      if (placementType === 'wall' && placementModes.some((m) => m !== 'wall')) c.err('placementModes', '壁掛家具只能使用 wall 模式');
      if (placementModes.includes('surface') && !stackTags.length) c.err('stackTags', 'surface 模式需要至少一個 stackTags，承載面才知道能不能接受它');
    }
  }
  if (placementType === 'rug' && collisionType === 'solid') c.warn('collisionType', '地毯通常使用 rug，避免擋住家具');
  let wallElevation: number | undefined;
  if (raw.wallElevation !== undefined) {
    if (!isNum(raw.wallElevation) || raw.wallElevation < 0) c.err('wallElevation', '需要 0 以上的數字');
    else wallElevation = clean(raw.wallElevation);
  } else if (placementType === 'wall') c.warn('wallElevation', '未填寫，預設由牆面中段開始');

  // ---- art
  let art: FurnitureDefinition['art'] = { kind: 'image', views: {} };
  const ra = raw.art;
  if (!isObj(ra)) c.err('art', '需要 art 設定');
  else if (ra.kind === 'image') art = { kind: 'image', views: views(c, ra.views, 'art.views', opts.assets) };
  else if (ra.kind === 'part') art = { kind: 'part' };
  else if (ra.kind === 'procedural' && typeof ra.model === 'string') {
    art = { kind: 'procedural', model: ra.model };
    if (!ra.model.startsWith('builtin.')) c.err('art.model', '只能使用內建模型');
  } else c.err('art.kind', '只能是 image、part 或 procedural');

  // ---- rotations: never claim a rotation the art cannot draw
  let availableRotations: Rotation[] = [];
  const drawable = art.kind === 'image' ? (Object.keys(art.views).map(Number) as Rotation[]).sort() : ROTS;
  if (raw.availableRotations === undefined) {
    availableRotations = art.kind === 'image' ? drawable : placementType === 'wall' ? [0, 1] : w === d ? [0] : [0, 1];
    if (art.kind === 'image') c.warn('availableRotations', `未填寫，依圖片視為 [${availableRotations.join(', ')}]`);
  } else if (!Array.isArray(raw.availableRotations)) c.err('availableRotations', '需要 0–3 的陣列');
  else {
    raw.availableRotations.forEach((r, i) => {
      if (!ROTS.includes(r as Rotation)) c.err(`availableRotations[${i}]`, '方向只能是 0–3');
      else if (!drawable.includes(r as Rotation)) c.err(`availableRotations[${i}]`, `方向 ${r} 沒有圖片（不會假裝存在）`);
      else if (!availableRotations.includes(r as Rotation)) availableRotations.push(r as Rotation);
    });
    availableRotations.sort();
  }
  if (!availableRotations.length) c.err('availableRotations', '至少需要一個可用方向');
  if (placementType === 'wall' && availableRotations.some((r) => r > 1)) c.err('availableRotations', '壁掛家具只有 0（右牆）與 1（左牆）兩個方向');

  // ---- surfaces
  const surfaces: SurfaceDef[] = [];
  if (raw.surfaces !== undefined && !Array.isArray(raw.surfaces)) c.err('surfaces', '必須是陣列');
  else (raw.surfaces as unknown[] | undefined ?? []).forEach((s, i) => {
    const p = `surfaces[${i}]`;
    if (!isObj(s)) { c.err(p, '需要物件'); return; }
    if (typeof s.id !== 'string' || !ID_PATTERN.test(s.id)) { c.err(`${p}.id`, '需要 ID'); return; }
    if (surfaces.some((x) => x.id === s.id)) c.err(`${p}.id`, `重複的承載面 ID「${s.id}」`);
    const r = rect(c, s.rect, `${p}.rect`, w, d);
    if (!isNum(s.z) || s.z < 0 || s.z > height + 1e-6) { c.err(`${p}.z`, `需要 0–${height} 之間的高度`); return; }
    const kind = s.kind === 'ground' ? 'ground' : 'items';
    if (s.kind !== undefined && s.kind !== 'ground' && s.kind !== 'items') c.err(`${p}.kind`, '只能是 items 或 ground');
    const accepts = strList(c, s.accepts, `${p}.accepts`);
    if (kind === 'items' && !accepts.length) c.warn(`${p}.accepts`, '沒有可接受的 stackTags，這個承載面放不了任何東西');
    if (s.name !== undefined && (typeof s.name !== 'string' || s.name.length > 30)) c.err(`${p}.name`, '名稱最多 30 字');
    if (s.enabled !== undefined && typeof s.enabled !== 'boolean') c.err(`${p}.enabled`, '只能是 true 或 false');
    if (r) {
      surfaces.push({
        id: s.id, ...(typeof s.name === 'string' && s.name ? { name: s.name.slice(0, 30) } : {}), ...(kind === 'ground' ? { kind } : {}),
        rect: r, z: clean(s.z), accepts, ...(s.enabled === false ? { enabled: false } : {}),
      });
    }
  });
  if (surfaces.length > LIMITS.maxSurfaces) c.err('surfaces', `最多 ${LIMITS.maxSurfaces} 個承載面`);

  // ---- collision volumes
  let collisionVolumes: LocalBox[] | undefined;
  if (raw.collisionVolumes !== undefined) {
    if (!Array.isArray(raw.collisionVolumes)) c.err('collisionVolumes', '必須是陣列');
    else {
      collisionVolumes = [];
      raw.collisionVolumes.forEach((b, i) => {
        const p = `collisionVolumes[${i}]`;
        const r = rect(c, b, p, w, d);
        if (!isObj(b) || !isNum(b.z0) || !isNum(b.z1)) { c.err(p, '需要 z0、z1'); return; }
        if (b.z1 <= b.z0) c.err(`${p}.z1`, 'z1 必須大於 z0');
        if (b.z0 < 0 || b.z1 > height + 1e-6) c.err(p, `高度超出 0–${height}`);
        if (r) collisionVolumes!.push({ ...r, z0: clean(b.z0), z1: clean(b.z1) });
      });
      if (!collisionVolumes.length) collisionVolumes = undefined;
      else if (collisionVolumes.length > LIMITS.maxVolumes) c.err('collisionVolumes', `最多 ${LIMITS.maxVolumes} 個碰撞體`);
    }
  }
  // surfaces must not sit inside the item's own collision (things placed there would collide with it)
  for (const [i, s] of surfaces.entries()) {
    if (s.kind === 'ground' || !collisionVolumes) continue;
    const inside = collisionVolumes.some((b) => s.z > b.z0 + 1e-6 && s.z < b.z1 - 1e-6 && s.rect.x0 < b.x1 && s.rect.x1 > b.x0 && s.rect.y0 < b.y1 && s.rect.y1 > b.y0);
    if (inside) c.warn(`surfaces[${i}].z`, '承載面位於自身碰撞體內，請確認碰撞體在承載面處留出空間');
  }

  // ---- variants
  const variants: VariantDef[] = [];
  if (raw.variants !== undefined && !Array.isArray(raw.variants)) c.err('variants', '必須是陣列');
  else (raw.variants as unknown[] | undefined ?? []).forEach((v, i) => {
    const p = `variants[${i}]`;
    if (!isObj(v) || typeof v.id !== 'string' || !ID_PATTERN.test(v.id)) { c.err(`${p}.id`, '需要 ID'); return; }
    if (variants.some((x) => x.id === v.id)) { c.err(`${p}.id`, `重複的變體 ID「${v.id}」`); return; }
    const swatch = typeof v.swatch === 'string' && COLOR.test(v.swatch) ? v.swatch : '#cccccc';
    if (v.swatch !== undefined && swatch !== v.swatch) c.err(`${p}.swatch`, '需要 #rrggbb 色碼');
    const params: Record<string, string> = {};
    if (isObj(v.params)) for (const [k, x] of Object.entries(v.params)) if (typeof x === 'string') params[k] = x.slice(0, 60);
    const out: VariantDef = { id: v.id, swatch, params };
    if (typeof v.name === 'string' && v.name.trim()) out.name = v.name.trim().slice(0, 30);
    if (v.views !== undefined) {
      if (art.kind !== 'image') c.err(`${p}.views`, '只有圖片家具可以有變體圖片');
      else {
        out.views = views(c, v.views, `${p}.views`, opts.assets);
        for (const r of Object.keys(out.views)) {
          if (!availableRotations.includes(Number(r) as Rotation)) c.warn(`${p}.views.${r}`, `方向 ${r} 不在 availableRotations，不會被使用`);
        }
      }
    }
    variants.push(out);
  });
  if (variants.length > LIMITS.maxVariants) c.err('variants', `最多 ${LIMITS.maxVariants} 個變體`);

  // ---- reserved fields
  const abilities = raw.abilities === undefined ? undefined : strList(c, raw.abilities, 'abilities').filter((a, i) => {
    if (ABILITIES.includes(a as FurnitureAbility)) return true;
    c.err(`abilities[${i}]`, `只能是 ${ABILITIES.join(' / ')}`);
    return false;
  }) as FurnitureAbility[];
  const fns = functions(c, raw.functions, 'functions');
  let limits: FurnitureLimits | undefined;
  if (raw.limits !== undefined) {
    if (!isObj(raw.limits)) c.err('limits', '必須是物件');
    else {
      const placement = limitList(c, raw.limits.placement, 'limits.placement');
      const activation = limitList(c, raw.limits.activation, 'limits.activation');
      limits = { ...(placement?.length ? { placement } : {}), ...(activation?.length ? { activation } : {}) };
    }
  }
  if (raw.interactionPoints !== undefined && (!Array.isArray(raw.interactionPoints) || raw.interactionPoints.length)) c.warn('interactionPoints', '保留欄位，目前只接受空陣列');
  if (raw.animation) c.warn('animation', '自訂家具的動畫尚未開放，已忽略');

  if (c.failed) return { issues: c.issues };
  const def: FurnitureDefinition = {
    id,
    schemaVersion,
    name,
    category,
    collectionId,
    tags: strList(c, raw.tags, 'tags'),
    ...(typeof raw.description === 'string' && raw.description.trim() ? { description: raw.description.trim().slice(0, 300) } : {}),
    art,
    footprint: { w, d },
    height,
    availableRotations,
    placementType,
    collisionType,
    stackTags,
    surfaces,
    variants,
    ...(wallElevation !== undefined ? { wallElevation } : {}),
    ...(placementModes ? { placementModes } : {}),
    ...(collisionVolumes ? { collisionVolumes } : {}),
    ...(typeof raw.standable === 'boolean' ? { standable: raw.standable } : {}),
    ...(typeof raw.jumpable === 'boolean' ? { jumpable: raw.jumpable } : {}),
    animation: null,
    interactionPoints: [],
    ...(raw.shadow === false ? { shadow: false } : {}),
    ...(raw.archived === true ? { archived: true } : {}),
    ...(typeof raw.creator === 'string' && raw.creator.trim() ? { creator: raw.creator.trim().slice(0, 60) } : {}),
    ...(typeof raw.source === 'string' && raw.source.trim() ? { source: raw.source.trim().slice(0, 200) } : {}),
    ...(raw.environmentTags !== undefined ? { environmentTags: strList(c, raw.environmentTags, 'environmentTags') } : {}),
    ...(raw.materialTags !== undefined ? { materialTags: strList(c, raw.materialTags, 'materialTags') } : {}),
    ...(abilities?.length ? { abilities } : {}),
    ...(fns?.length ? { functions: fns } : {}),
    ...(limits && (limits.placement || limits.activation) ? { limits } : {}),
    createdAt: isNum(raw.createdAt) ? raw.createdAt : now,
    updatedAt: isNum(raw.updatedAt) ? raw.updatedAt : now,
  };
  if (Array.isArray(raw.walkableSurfaces)) {
    const ws = raw.walkableSurfaces.filter(isObj).map((s, i) => {
      const r = rect(c, s.rect, `walkableSurfaces[${i}].rect`, w, d);
      return r && typeof s.id === 'string' && isNum(s.z) ? { id: s.id, rect: r, z: clean(s.z) } : undefined;
    }).filter((x): x is NonNullable<typeof x> => !!x);
    if (ws.length) def.walkableSurfaces = ws;
  }
  return { value: def, issues: c.issues };
}

/** Validates a custom floor / wallpaper. */
export function checkCustomMaterial(raw: unknown, opts: DefinitionOptions = {}): CheckResult<CustomMaterial> {
  const c = new Ctx();
  const now = opts.now ?? Date.now();
  if (!isObj(raw)) { c.err('', '素材定義必須是 JSON 物件'); return { issues: c.issues }; }
  const id = typeof raw.id === 'string' ? raw.id : '';
  if (!ID_PATTERN.test(id)) c.err('id', '需要 ID');
  const kind = raw.kind;
  if (kind !== 'floor' && kind !== 'wallpaper') c.err('kind', '只能是 floor 或 wallpaper');
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 40) : '';
  if (!name) c.err('name', '需要名稱');
  if (typeof raw.assetId !== 'string' || !raw.assetId) c.err('assetId', '需要圖片素材');
  else if (opts.assets && !opts.assets(raw.assetId)) c.err('assetId', `找不到圖片素材 ${raw.assetId}`);
  const repeat = isNum(raw.repeat) ? raw.repeat : 1;
  if (!(repeat >= 0.25 && repeat <= 8)) c.err('repeat', '一張圖覆蓋的格數需在 0.25–8 之間');
  const mode = raw.mode === 'iso' ? 'iso' : 'flat';
  const swatch = typeof raw.swatch === 'string' && COLOR.test(raw.swatch) ? raw.swatch : '#dddddd';
  if (raw.schemaVersion !== undefined && (!isNum(raw.schemaVersion) || raw.schemaVersion > FURNITURE_SCHEMA_VERSION)) c.err('schemaVersion', '不支援的資料版本');
  if (c.failed) return { issues: c.issues };
  return {
    value: {
      id, kind: kind as 'floor' | 'wallpaper', name, swatch, custom: true, schemaVersion: FURNITURE_SCHEMA_VERSION,
      assetId: raw.assetId as string, repeat, mode,
      ...(kind === 'wallpaper' ? { fit: raw.fit === 'stretch' ? 'stretch' as const : 'repeat' as const } : {}),
      ...(recipe(c, raw.source, 'source') ? { source: recipe(new Ctx(), raw.source, 'source') } : {}),
      ...(raw.mirror === true ? { mirror: true } : {}),
      ...(typeof raw.collectionId === 'string' && ID_PATTERN.test(raw.collectionId) ? { collectionId: raw.collectionId } : {}),
      tags: strList(c, raw.tags, 'tags'),
      ...(raw.archived === true ? { archived: true } : {}),
      createdAt: isNum(raw.createdAt) ? raw.createdAt : now,
      updatedAt: isNum(raw.updatedAt) ? raw.updatedAt : now,
    },
    issues: c.issues,
  };
}

/** Human readable one-liner per issue. */
export function formatIssue(i: Issue): string {
  return `${i.level === 'error' ? '錯誤' : '提醒'} ${i.path || '(根)'}：${i.message}`;
}
