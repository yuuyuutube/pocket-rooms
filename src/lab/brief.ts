/**
 * FURNITURE GENERATION BRIEF (pure, no DOM): turns a short request into
 *  - the exact canvas / anchor numbers (from the same reference renderer the lab uses),
 *  - a prompt for image generation AIs,
 *  - a prompt for coding agents (files, metadata, validation, import),
 *  - a furniture pack JSON template (docs/FURNITURE_PACK_FORMAT.md),
 *  - a Markdown brief bundling all of it.
 * Every number comes from the engine constants; nothing calls an external service.
 */
import { ENGINE } from '../engine/config';
import { CHARACTER_HEIGHT } from '../dev/scaleReference';
import type { CategoryId, FurnitureDefinition, LocalRect, PlacementMode, Rotation, SurfaceDef } from '../model/types';
import { FURNITURE_SCHEMA_VERSION } from '../model/types';
import { referenceImage, type ReferenceSpec } from './reference';
import { CATEGORY_NAMES } from './draft';
import { DEFAULT_ACCEPTS, shelfVolumes } from './spatial';

export const PACK_KIND = 'pocket-rooms/furniture';
export const PACK_FORMAT_VERSION = 1;

export type BriefPlacement = 'floor' | 'tabletop' | 'wall' | 'rug' | 'spatial';
export type BriefMode = 'image' | 'agent';

export interface Brief {
  name: string;
  /** File / id slug (a-z, 0-9, -). */
  slug: string;
  description: string;
  category: CategoryId;
  series: string;
  primary: string;
  secondary: string;
  materials: string;
  footprint: { w: number; d: number };
  height: number;
  rotations: Rotation[];
  placement: BriefPlacement;
  /** Surface heights (height units); without a rect a surface spans the footprint with a small inset. */
  surfaces: Array<{ name: string; z: number; rect?: LocalRect }>;
  variants: Array<{ name: string; color: string }>;
  notes: string;
  /** Existing definitions used as style references / the scale reference. */
  styleRefs: string[];
  scaleRef?: string;
}

export function newBrief(): Brief {
  return {
    name: '', slug: 'new-furniture', description: '', category: 'table', series: '', primary: '#f4a7b9', secondary: '#fff4e6', materials: '',
    footprint: { w: 1, d: 1 }, height: 1, rotations: [0, 1], placement: 'floor', surfaces: [], variants: [], notes: '', styleRefs: [],
  };
}

/** Prefills a brief from a definition being edited in the lab. */
export function briefFromDefinition(def: FurnitureDefinition): Brief {
  const modes = def.placementModes ?? [];
  const placement: BriefPlacement = def.placementType === 'wall' ? 'wall' : def.placementType === 'rug' ? 'rug'
    : modes.includes('spatial') ? 'spatial' : def.stackTags.length && def.footprint.w <= 0.5 && def.footprint.d <= 0.5 ? 'tabletop' : 'floor';
  return {
    ...newBrief(),
    name: def.name, slug: slugify(def.name) || 'furniture', description: def.description ?? '', category: def.category,
    footprint: { ...def.footprint }, height: def.height, rotations: [...def.availableRotations], placement,
    surfaces: def.surfaces.map((s) => ({ name: s.name ?? s.id, z: s.z, rect: { ...s.rect } })),
    variants: def.variants.map((v) => ({ name: v.name ?? v.id, color: v.swatch.slice(0, 7) })),
  };
}

export function slugify(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}

const r2 = (v: number) => Math.round(v * 1000) / 1000;
const rotationsOf = (b: Brief): Rotation[] => {
  const allowed = b.placement === 'wall' ? [0, 1] : [0, 1, 2, 3];
  const list = [...new Set(b.rotations)].filter((r) => allowed.includes(r)).sort() as Rotation[];
  return list.length ? list : [0];
};

export function referenceSpec(b: Brief, opts: Partial<ReferenceSpec> = {}): ReferenceSpec {
  return {
    footprint: b.footprint, height: b.height, placementType: b.placement === 'wall' ? 'wall' : b.placement === 'rug' ? 'rug' : 'floor',
    surfaces: surfacesOf(b).map((s) => ({ rect: s.rect, z: s.z })), ...opts,
  };
}

function surfacesOf(b: Brief): SurfaceDef[] {
  const inset = (n: number) => (n > 0.5 ? 0.0625 : 0);
  const { w, d } = b.footprint;
  const full = { x0: inset(w), y0: inset(d), x1: r2(w - inset(w)), y1: r2(d - inset(d)) };
  return b.surfaces.map((s, i) => {
    const r = s.rect;
    const rect = r && r.x1 <= w + 1e-6 && r.y1 <= d + 1e-6 && r.x0 < r.x1 && r.y0 < r.y1 ? { ...r } : full;
    return { id: i === 0 ? 'top' : `s${i + 1}`, name: s.name || undefined, rect, z: Math.min(b.height, s.z), accepts: [...DEFAULT_ACCEPTS] };
  });
}

/** File name of one drawing. */
export function artFile(b: Brief, rot: Rotation, variant?: number) {
  return `images/${b.slug}${variant ? `-v${variant + 1}` : ''}-r${rot}.png`;
}

/** Canvas + anchor of every rotation (template canvases, 2x art). */
export function canvases(b: Brief) {
  return rotationsOf(b).map((r) => {
    const t = referenceImage(referenceSpec(b, { template: true, pxPerWorld: 2 }), r);
    return { rot: r, width: t.width, height: t.height, anchor: t.anchor, scale: t.scale };
  });
}

/** Furniture pack JSON template (files referenced by relative path; see FURNITURE_PACK_FORMAT). */
export function packTemplate(b: Brief, now = Date.now()) {
  const rots = rotationsOf(b);
  const cv = canvases(b);
  const view = (r: Rotation, v?: number) => {
    const c = cv.find((x) => x.rot === r)!;
    return { file: artFile(b, r, v), anchor: c.anchor, scale: c.scale };
  };
  const views = Object.fromEntries(rots.map((r) => [String(r), view(r)]));
  const modes: PlacementMode[] | undefined = b.placement === 'tabletop' ? ['ground', 'surface'] : b.placement === 'spatial' ? ['spatial'] : undefined;
  const id = `${slugify(b.series) || 'my-series'}.${b.slug}`;
  const def: Record<string, unknown> = {
    id, schemaVersion: FURNITURE_SCHEMA_VERSION, name: b.name || '新家具', category: b.category,
    collectionId: slugify(b.series) || 'my-series', tags: [], ...(b.description ? { description: b.description } : {}),
    art: { kind: 'image', views }, footprint: { ...b.footprint }, height: b.height, availableRotations: rots,
    placementType: b.placement === 'wall' ? 'wall' : b.placement === 'rug' ? 'rug' : 'floor',
    collisionType: b.placement === 'rug' ? 'rug' : 'solid',
    stackTags: b.placement === 'tabletop' ? ['small'] : [],
    surfaces: surfacesOf(b),
    variants: b.variants.map((v, i) => ({
      id: slugify(v.name) || `v${i + 1}`, name: v.name, swatch: v.color, params: {},
      ...(i > 0 ? { views: Object.fromEntries(rots.map((r) => [String(r), view(r, i)])) } : {}),
    })),
    ...(modes ? { placementModes: modes } : {}),
    // surfaces below the top need layered collision (planks + panels), or the body would block them
    ...(b.placement !== 'rug' && surfacesOf(b).some((s) => s.z < b.height - 1e-6)
      ? { collisionVolumes: shelfVolumes({ footprint: b.footprint, height: b.height, surfaces: surfacesOf(b) } as FurnitureDefinition) } : {}),
    ...(b.placement === 'wall' ? { wallElevation: 1.25, shadow: false } : {}),
    ...(b.placement === 'spatial' ? { shadow: false } : {}),
    createdAt: now, updatedAt: now,
  };
  return {
    kind: PACK_KIND, formatVersion: PACK_FORMAT_VERSION,
    collections: [{ id: def.collectionId, name: b.series || '我的系列', color: b.primary }],
    furniture: [def],
  };
}

/** Every file the artist / agent must deliver. */
export function deliverables(b: Brief): string[] {
  const rots = rotationsOf(b);
  const files = ['furniture.json', ...rots.map((r) => artFile(b, r))];
  b.variants.forEach((_, i) => { if (i > 0) files.push(...rots.map((r) => artFile(b, r, i))); });
  return files;
}

const FACING: Record<Rotation, string> = {
  0: 'front faces the lower-left of the screen',
  1: 'front faces the lower-right of the screen',
  2: 'back view, front faces the upper-left',
  3: 'back view, front faces the upper-right',
};
const FACING_ZH: Record<Rotation, string> = { 0: '正面朝左下', 1: '正面朝右下', 2: '背面（正面朝左上）', 3: '背面（正面朝右上）' };
const PLACEMENT_ZH: Record<BriefPlacement, string> = { floor: '地面家具', tabletop: '桌面小物（地面或家具上）', wall: '壁掛家具（背面貼牆）', rug: '地毯 / 地面裝飾', spatial: '可懸空的空間裝飾' };

export interface BriefContext {
  /** Display names of the selected reference furniture. */
  styleNames: string[];
  scaleName?: string;
}

/** Prompt for image generation AIs (English: the language most image models follow best). */
export function imagePrompt(b: Brief, ctx: BriefContext): string {
  const rots = rotationsOf(b);
  const cv = canvases(b);
  const tileW = ENGINE.tileW * 2, tileH = ENGINE.tileH * 2, unit = ENGINE.zPx * 2;
  const lines = [
    `Original furniture sprite for a cozy isometric room-decoration game (POCKET ROOMS).`,
    ``,
    `ITEM: ${b.name || 'furniture'}${b.description ? ` — ${b.description}` : ''}`,
    `Type: ${CATEGORY_NAMES[b.category]} (${b.placement}). Main colour ${b.primary}, secondary colour ${b.secondary}.${b.materials ? ` Materials: ${b.materials}.` : ''}`,
    b.notes ? `Extra: ${b.notes}` : '',
    ``,
    `STYLE`,
    `- Nostalgic Japanese social-game furniture made for chibi (two-head-tall) characters: wide comfy seats, short sturdy legs, thick tabletops, full cushions.`,
    `- Flat colour blocks only: NO outlines (no dark contour on the silhouette or inner edges), no gradients, no realistic texture, no glossy highlights.`,
    `- Volume from 2–3 flat tones: top faces lightest (+13%), faces toward the lower-left = base colour, faces toward the lower-right darker (−22%, slightly cool).`,
    `- Light comes from the upper-left of the screen in every view (re-shade each view; never just rotate or flip the picture).`,
    `- 3–4 main colours, warm and clear. Keep 1–2 memorable details; drop details too small to read at small size. No text, logos or brand marks.`,
    ctx.styleNames.length ? `- Match the look of these existing pieces (style reference board attached): ${ctx.styleNames.join(', ')}.` : '',
    ``,
    `PROJECTION AND SIZE (exact)`,
    `- 2:1 dimetric isometric. One floor tile is a ${tileW} × ${tileH} px diamond at the delivered 2x resolution. One height unit = ${unit} px.`,
    `- Footprint ${b.footprint.w} × ${b.footprint.d} tiles, height ${b.height} unit${b.height === 1 ? '' : 's'} (${Math.round(b.height * unit)} px tall above the floor).`,
    `- Scale: a chibi character is ${CHARACTER_HEIGHT} units (${CHARACTER_HEIGHT * unit} px) tall.${ctx.scaleName ? ` Keep the proportions of "${ctx.scaleName}" (attached).` : ''}`,
    b.surfaces.length ? `- Flat surfaces where small items will stand: ${b.surfaces.map((s) => `${s.name || 'surface'} at height ${s.z} (${Math.round(s.z * unit)} px)`).join(', ')}. Keep them flat, open and clearly visible.` : '',
    b.placement === 'wall' ? `- Wall item: the back is flat against the wall; draw no floor contact.` : '',
    b.placement === 'rug' ? `- Flat on the floor, almost no thickness.` : '',
    b.placement === 'spatial' ? `- Floats in the air: no legs or stand unless part of the design.` : '',
    ``,
    `VIEWS (one separate image each, same object, same size, same colours)`,
    ...rots.map((r) => {
      const c = cv.find((x) => x.rot === r)!;
      return `- View ${r}: ${FACING[r]}. Canvas ${c.width} × ${c.height} px; the footprint centre at floor level sits at pixel (${c.anchor.x}, ${c.anchor.y}).`;
    }),
    ``,
    `OUTPUT`,
    `- PNG with a fully transparent background, one object per image, nothing else in the picture.`,
    `- No floor, no cast shadow, no glow, no ground plane (the game adds a soft contact shadow).`,
    `- The attached reference images (grid, footprint, height box, anchor cross, arrows, mannequin) are construction guides only. Do NOT draw any guide line, grid, label, arrow or the mannequin in the final image.`,
    `- Leave 2–8 px of transparent margin; do not crop the object.`,
    ``,
    `ORIGINALITY`,
    `- Original design. Do not copy, trace or recreate assets, furniture, logos or characters from Ameba Pigg or any other game; only the general nostalgic mood is shared.`,
  ];
  return lines.filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n').trim();
}

/** Prompt for coding agents (Traditional Chinese, field names in English). */
export function agentPrompt(b: Brief, ctx: BriefContext): string {
  const rots = rotationsOf(b);
  const cv = canvases(b);
  const files = deliverables(b);
  const json = JSON.stringify(packTemplate(b, 0), null, 2);
  return [
    `# 任務：為 POCKET ROOMS 製作家具「${b.name || '新家具'}」`,
    ``,
    `你要交付一個 POCKET ROOMS 家具素材包（資料夾或 ZIP），由玩家在 FURNITURE LAB 匯入。不要修改遊戲程式碼或引擎；只產生素材與資料。`,
    ``,
    `## 先讀`,
    `- docs/FURNITURE_CREATION_GUIDE.md（流程）`,
    `- docs/FURNITURE_ART_GUIDELINE.md（美術：第 1–9、12 節）`,
    `- docs/FURNITURE_SCHEMA.md（欄位、型別、範圍）與 docs/FURNITURE_PACK_FORMAT.md（素材包）`,
    `- docs/reference/（格子、方塊、比例表、方向、繪製模板）`,
    ``,
    `## 家具需求`,
    `- 名稱：${b.name || '（未填）'}；分類：${CATEGORY_NAMES[b.category]}；系列：${b.series || '（未填）'}`,
    `- 外觀：${b.description || '（未填）'}`,
    `- 主色 ${b.primary}、次色 ${b.secondary}${b.materials ? `；材質：${b.materials}` : ''}`,
    `- 擺放：${PLACEMENT_ZH[b.placement]}；占地 ${b.footprint.w} × ${b.footprint.d} 格；高度 ${b.height} 單位`,
    `- 方向：${rots.map((r) => `${r}（${FACING_ZH[r]}）`).join('、')}。沒有畫的方向不要列入 availableRotations；左右不對稱的家具不要用鏡像。`,
    b.surfaces.length ? `- 承載面：${b.surfaces.map((s) => `${s.name || '承載面'} z=${s.z}`).join('、')}；accepts 預設 ${DEFAULT_ACCEPTS.join(' / ')}。承載面不可被家具自己的碰撞體包住（多層架請用 collisionVolumes 分層）。` : '- 承載面：無',
    b.variants.length ? `- 配色變體：${b.variants.map((v) => `${v.name}（${v.color}）`).join('、')}。第一個為預設；其餘各自一組圖片（variants[].views），占地、碰撞、承載面共用。` : '',
    ctx.styleNames.length ? `- 美術參考（既有家具）：${ctx.styleNames.join('、')}` : '',
    ctx.scaleName ? `- 比例參考：${ctx.scaleName}` : '',
    b.notes ? `- 其他：${b.notes}` : '',
    ``,
    `## 美術規格（實際引擎數值）`,
    `- 2:1 等角；地板菱形 ${ENGINE.tileW} × ${ENGINE.tileH} 世界 px；1 高度單位 = ${ENGINE.zPx} 世界 px；素材用 2x（scale 0.5）。`,
    `- 透明背景 PNG（或 WebP）；無深色描邊、無漸層；光源固定在畫面左上；不畫地面陰影；不得含參考線、文字、商標。`,
    `- 原創設計：不得擷取、描摹或重製 Ameba Pigg 或其他遊戲的素材、家具、商標、角色。`,
    ``,
    `## 畫布與錨點（直接寫入 JSON）`,
    ...rots.map((r) => {
      const c = cv.find((x) => x.rot === r)!;
      return `- 方向 ${r}：畫布 ${c.width} × ${c.height} px，anchor (${c.anchor.x}, ${c.anchor.y})，scale ${c.scale}`;
    }),
    `- anchor = 占地中心在地面高度的像素。若最後裁切了透明邊，anchor 要一起扣掉裁切的位移。`,
    ``,
    `## 交付檔案`,
    ...files.map((f) => `- ${f}`),
    ``,
    `## furniture.json 範本`,
    '```json',
    json,
    '```',
    ``,
    `## 驗證與匯入`,
    `1. \`npm run furniture:validate -- <素材包資料夾或 furniture.json>\`：必須沒有錯誤（提醒需逐條確認）。`,
    `2. 遊戲中：家具工坊 → 匯入 → 選擇資料夾內的檔案或 ZIP → 檢查匯入報告。`,
    `3. 在工坊的測試室（場景 A–F）確認對齊、碰撞、承載面與旋轉。`,
    ``,
    `## 限制`,
    `- 不修改 src/ 內任何程式；不新增 JavaScript、SVG 或其他可執行內容；JSON 只能用文件列出的欄位。`,
    `- id 只用小寫英數、點、底線、連字號；不得與內建家具重複。`,
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n').trim();
}

export function briefMarkdown(b: Brief, ctx: BriefContext): string {
  const rots = rotationsOf(b);
  return [
    `# FURNITURE GENERATION BRIEF — ${b.name || '新家具'}`,
    ``,
    `| 項目 | 內容 |`,
    `| --- | --- |`,
    `| 分類 | ${CATEGORY_NAMES[b.category]} |`,
    `| 系列 | ${b.series || '—'} |`,
    `| 擺放 | ${PLACEMENT_ZH[b.placement]} |`,
    `| 占地 / 高度 | ${b.footprint.w} × ${b.footprint.d} 格 / ${b.height} 單位 |`,
    `| 方向 | ${rots.map((r) => `${r} ${FACING_ZH[r]}`).join('、')} |`,
    `| 承載面 | ${b.surfaces.length ? b.surfaces.map((s) => `${s.name || '承載面'} ${s.z}`).join('、') : '無'} |`,
    `| 配色 | ${b.variants.length ? b.variants.map((v) => `${v.name} ${v.color}`).join('、') : `${b.primary} / ${b.secondary}`} |`,
    ``,
    `參考圖：${rots.map((r) => `\`reference/${b.slug}-r${r}.png\`（說明圖）、\`reference/${b.slug}-r${r}-template.png\`（透明繪製模板）`).join('；')}${ctx.styleNames.length ? '；`reference/style-board.png`（既有家具參考）' : ''}。參考線只是製作依據，不是最終圖片內容。`,
    ``,
    `## A. 圖片生成 AI Prompt`,
    ``,
    '```text',
    imagePrompt(b, ctx),
    '```',
    ``,
    `## B. AI Coding Agent Prompt`,
    ``,
    agentPrompt(b, ctx).replace(/^# /, '### '),
  ].join('\n');
}
