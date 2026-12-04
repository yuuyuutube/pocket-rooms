/** Permanent furniture art review; all sprites use identical world-pixel scaling. */
import { MY_FIRST_ROOM } from '../content/furniture/my-first-room';
import { renderModel } from '../art/models';
import { scaleReferenceSvg } from './scaleReference';
import { CHRISTMAS } from '../content/furniture/christmas';
import { SNOWVIEW_INN } from '../content/furniture/snowview-inn';
import { SHEEP_NEW_YEAR } from '../content/furniture/sheep-new-year';
import { BLOCK_STUDIO } from '../content/furniture/block-studio';
import { EXTERIORS } from '../content/exteriors';
import { exteriorThumb } from '../art/exterior';

const params = new URLSearchParams(location.search);
const scale = Math.max(0.5, Math.min(6, Number(params.get('s')) || 1.5));
const only = params.get('only');
const collection = params.get('collection');
const variantsCount = Math.max(1, Math.min(8, Number(params.get('v')) || 1));
const root = document.getElementById('g')!;
const style = document.createElement('style');
style.textContent = `
*{box-sizing:border-box}body{margin:0;color:#30413e;font:15px/1.6 system-ui,sans-serif;background:#edf0ed}
header{padding:20px 24px;background:#fff}h1{font-size:22px;margin:0 0 4px}p{margin:4px 0}a{color:#327b6a}
nav{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:12px}button{font:inherit;cursor:pointer;border:1px solid #bccbc4;border-radius:6px;background:#fff;padding:5px 12px;color:inherit}
button[aria-pressed=true]{background:#335c50;color:white}main{padding:20px 24px}h2{font-size:18px;margin:0 0 6px}
.refs,.models{display:flex;flex-wrap:wrap;align-items:flex-start;gap:12px}.refs{margin:16px 0 28px}
figure{margin:0;padding:14px;background:var(--paper,#fff);border-radius:8px;overflow:auto}figcaption{font-weight:600;margin-bottom:8px}.views{display:flex;gap:10px;align-items:flex-end}.view{display:flex;flex-direction:column;align-items:center;gap:4px}.view small{font-size:12px;color:#789087}.hint{color:#637c70}img{display:block;max-width:none}
`;
document.head.appendChild(style);
root.innerHTML = `<header><h1>家具美術檢視</h1><p>無描邊色塊 · 二頭身比例 · 四方向</p><nav><a href="./">回房間</a><span>底色</span><button data-paper="#ffffff" aria-pressed="true">白色</button><button data-paper="#d8ded8" aria-pressed="false">淺灰</button><button data-paper="#5c6463" aria-pressed="false">深灰</button><span>倍率 ${scale}×</span><a href="?s=1">1×</a><a href="?s=1.5">1.5×</a><a href="?s=2">2×</a><a href="?s=${scale}&v=8">全部配色</a></nav></header><main><section id="scale"><h2>二頭身比例基準</h2><p class="hint">同一倍率：站姿人偶高 1.5 單位（72 世界 px），頭與身體各 36 px。人偶僅供美術比較。</p><div class="refs"></div></section><h2>家具四方向</h2><p class="hint">每列依序為正面左向、正面右向、背面左向、背面右向。家具沿用實際世界尺寸。</p><div class="models"></div></main>`;
for (const anchor of root.querySelectorAll<HTMLAnchorElement>('header nav a[href^="?s="]')) {
  const url = new URL(anchor.href);
  for (const key of ['only', 'collection', 'v']) {
    const value = params.get(key);
    if (value && !url.searchParams.has(key)) url.searchParams.set(key, value);
  }
  anchor.href = '?' + url.searchParams.toString();
}
if (only === 'exterior' || only === 'rooms') {
  root.querySelector('main > h2')?.remove();
  root.querySelector('main > p.hint')?.remove();
}
if (only === 'rooms') {
  root.querySelector('header h1')!.textContent = '範例房美術檢視';
  root.querySelector('header p')!.textContent = '空中樓閣 · 高牆庭院 · 可下載與自由改造';
  root.querySelector('header nav')!.innerHTML = '<a href="./">回房間</a>';
}
for (const button of root.querySelectorAll<HTMLButtonElement>('[data-paper]')) {
  button.onclick = () => {
    document.body.style.setProperty('--paper', button.dataset.paper!);
    for (const b of root.querySelectorAll('[data-paper]')) b.setAttribute('aria-pressed', String(b === button));
  };
}
function img(svg: string, w: number, h: number, title: string): HTMLImageElement {
  const image = new Image();
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  image.width = Math.ceil(w * scale); image.height = Math.ceil(h * scale);
  image.alt = title;
  return image;
}
if (only || collection) root.querySelector('#scale')!.remove();
const seriesNav = document.createElement('nav');
for (const [name, href] of [['全部家具', '?s=1.5'], ['綿羊迎春・福氣小町', '?collection=sheep-new-year&s=1.5'], ['雪見溫泉旅館', '?collection=snowview-inn&s=1.5'], ['聖誕節系列', '?collection=warm-christmas&s=1.5'], ['房間外景', '?only=exterior'], ['空中樓閣範例房', '?only=rooms']]) {
  const a = document.createElement('a'); a.textContent = name; a.href = href; seriesNav.appendChild(a);
}
root.querySelector('header')!.appendChild(seriesNav);
if (only === 'rooms') void import('./skyRooms').then(({showSkyRooms})=>showSkyRooms(root.querySelector('main')!));
for (const id of only || collection ? [] : ['mfr-dining-chair', 'mfr-long-table', 'mfr-loveseat', 'mfr-bed', 'mfr-wardrobe']) {
  const def = MY_FIRST_ROOM.find((d) => d.id === id)!;
  const svg = scaleReferenceSvg(id);
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  const figure = document.createElement('figure');
  const caption = document.createElement('figcaption'); caption.textContent = def.name;
  figure.append(caption, img(svg, Number(doc.getAttribute('width')), Number(doc.getAttribute('height')), `${def.name}與二頭身人偶比例`));
  root.querySelector('.refs')!.appendChild(figure);
}
for (const def of [...MY_FIRST_ROOM, ...BLOCK_STUDIO, ...CHRISTMAS, ...SNOWVIEW_INN, ...SHEEP_NEW_YEAR]) {
  if (only && !def.id.includes(only)) continue;
  if (collection && def.collectionId !== collection) continue;
  for (const v of def.variants.slice(0, variantsCount)) {
    const figure = document.createElement('figure');
    const caption = document.createElement('figcaption'); caption.textContent = `${def.name} · ${v.id}`;
    const views = document.createElement('div'); views.className = 'views';
    for (const r of def.availableRotations) {
      if (def.art.kind !== 'procedural') continue;
      const art = renderModel(def.art.model, v.params, r);
      const view = document.createElement('div'); view.className = 'view';
      const label = document.createElement('small'); label.textContent = `方向 ${r}`;
      view.append(img(art.svg, art.width, art.height, `${def.name} ${v.id} 方向 ${r}`), label);
      views.appendChild(view);
    }
    figure.append(caption, views); root.querySelector('.models')!.appendChild(figure);
  }
}
if (!only || only === 'exterior') {
  const section = document.createElement('section');
  const title = document.createElement('h2'); title.textContent = '房間外景'; section.appendChild(title);
  const previews = document.createElement('div'); previews.className = 'models';
  for (const e of EXTERIORS) {
    if (collection && e.collectionId !== collection) continue;
    const figure = document.createElement('figure'), caption = document.createElement('figcaption'), image = new Image();
    caption.textContent = e.name; image.src = exteriorThumb(e.id)!; image.alt = e.name; image.style.width = '360px';
    figure.append(caption, image); previews.appendChild(figure);
  }
  if (previews.childElementCount) { section.appendChild(previews); root.querySelector('main')!.appendChild(section); }
}
