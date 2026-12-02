/** Dev-only page: every built-in model in all rotations, for art review. */
import { MY_FIRST_ROOM } from '../content/furniture/my-first-room';
import { renderModel } from '../art/models';

const root = document.getElementById('g')!;
const scale = Number(new URLSearchParams(location.search).get('s') ?? 1.5);
const only = new URLSearchParams(location.search).get('only');
root.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;padding:8px';
for (const def of MY_FIRST_ROOM) {
  if (only && !def.id.includes(only)) continue;
  const variants = def.variants.length ? def.variants : [{ id: '-', params: {}, swatch: '' }];
  for (const v of variants.slice(0, Number(new URLSearchParams(location.search).get('v') ?? 1))) {
    const cell = document.createElement('div');
    cell.style.cssText = 'background:#fffaf2;border-radius:8px;padding:6px;display:flex;align-items:flex-end;gap:4px';
    for (const r of def.availableRotations) {
      if (def.art.kind !== 'procedural') continue;
      const art = renderModel(def.art.model, v.params, r);
      const img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(art.svg);
      img.width = art.width * scale;
      img.height = art.height * scale;
      img.title = `${def.name} r${r}`;
      cell.appendChild(img);
    }
    root.appendChild(cell);
  }
}
