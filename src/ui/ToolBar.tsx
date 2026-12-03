/** Contextual bar for the active tool (placing furniture, painting floor, wallpaper). */
import { useEffect, useState } from 'preact/hooks';
import { useStudio } from './hooks';
import { Icon, IconButton, Segmented, swatchStyle } from './components/controls';
import { materialThumb, useFurnitureThumb } from './thumbs';
import type { FurnitureDefinition, Rotation } from '../model/types';
import { floorMaterial, wallMaterial } from '../art/materials';
import { rememberBrush } from './Inventory';
import type { FloorBrush } from '../studio/studio';
import * as I from './icons';
import { BlueprintToolBar } from './blueprints/BlueprintToolBar';

export function ToolBar() {
  const [s, studio] = useStudio();
  const [shake, setShake] = useState(false);
  useEffect(() => {
    if (!s.bump) return;
    setShake(true);
    const t = setTimeout(() => setShake(false), 380);
    return () => clearTimeout(t);
  }, [s.bump]);

  const t = s.tool;
  if (s.mode !== 'edit' || s.photo || t.kind === 'select') return null;
  const close = <IconButton icon={I.mdiClose} label="結束 (Esc)" tone="ghost" onClick={() => studio.setTool({ kind: 'select' })} />;

  if (t.kind === 'place') {
    const def = studio.catalog.get(t.defId);
    if (!def) return null;
    const fav = s.favorites.includes(def.id);
    return (
      <div class={`toolbar ${shake ? 'shake' : ''}`}>
        <PlaceThumb def={def} variant={t.variant} rotation={t.rotation} />
        {def.variants.length > 1 && (
          <div class="variant-row" role="radiogroup" aria-label="顏色">
            {def.variants.map((v) => (
              <button
                type="button"
                role="radio"
                aria-checked={v.id === t.variant}
                aria-label={v.name ?? v.id}
                class={`swatch sm ${v.id === t.variant ? 'is-on' : ''}`}
                style={swatchStyle(v.swatch)}
                onClick={() => studio.setPlaceVariant(v.id)}
              />
            ))}
          </div>
        )}
        {def.placementType !== 'wall' && def.availableRotations.length > 1 && (
          <IconButton icon={I.mdiRotateRight} label="旋轉 (R)" onClick={() => studio.rotatePlacing()} />
        )}
        <IconButton icon={fav ? I.mdiHeart : I.mdiHeartOutline} label={fav ? '取消最愛' : '加入最愛'} active={fav} onClick={() => studio.toggleFavorite(def.id)} />
        <span class="bar-sep" />
        {close}
      </div>
    );
  }

  if (t.kind === 'blueprint') return <BlueprintToolBar shake={shake} />;

  if (t.kind === 'pick') {
    return (
      <div class="toolbar">
        <span class="tool-thumb tool-icon"><Icon path={I.mdiEyedropper} size={26} /></span>
        {close}
      </div>
    );
  }

  if (t.kind === 'floor') {
    const m = floorMaterial(t.material);
    return (
      <div class="toolbar">
        <img class="tool-thumb mat" src={materialThumb(m)} alt={m.name} draggable={false} />
        <Segmented<FloorBrush>
          label="筆刷"
          value={t.brush}
          onChange={(b) => { rememberBrush(b); studio.setTool({ ...t, brush: b }); }}
          options={[
            { value: 'brush', icon: I.mdiBrush, label: '畫筆' },
            { value: 'rect', icon: I.mdiSelectDrag, label: '框選' },
            { value: 'fill', icon: I.mdiFormatColorFill, label: '整片填滿' },
          ]}
        />
        <span class="bar-sep" />
        {close}
      </div>
    );
  }

  const m = wallMaterial(t.material);
  return (
    <div class="toolbar">
      <img class="tool-thumb mat wall" src={materialThumb(m)} alt={m.name} draggable={false} />
      <IconButton icon={I.isoBothWalls} stroke label="兩面牆一起換" onClick={() => studio.applyWallpaperBoth(t.material)} />
      <span class="bar-sep" />
      {close}
    </div>
  );
}

function PlaceThumb({ def, variant, rotation }: { def: FurnitureDefinition; variant?: string; rotation: Rotation }) {
  const src = useFurnitureThumb(def, variant, rotation);
  return src ? <img class="tool-thumb" src={src} alt={def.name} draggable={false} /> : <span class="tool-thumb" />;
}
