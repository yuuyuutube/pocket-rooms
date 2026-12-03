/** Small shared pieces of the furniture collection (album, series pages, detail sheet). */
import type { CategoryId, CollectionDef, FurnitureDefinition } from '../../model/types';
import type { RoomMeta } from '../../data/repo';
import { busiestRoom, type UsageIndex } from '../../data/furnitureUsage';
import { Icon } from '../components/controls';
import { useFurnitureThumb } from '../thumbs';
import { assetUrl } from '../../data/assets';
import { kvGet } from '../../data/db';
import * as I from '../icons';

export const FURNITURE_CATEGORY_ICON: Record<CategoryId, string> = {
  table: I.mdiTableChair, sofa: I.mdiSofaOutline, bed: I.mdiBedOutline, storage: I.mdiDresserOutline, plant: I.mdiSprout,
  light: I.mdiLampOutline, food: I.mdiCupcake, appliance: I.mdiTelevisionClassic, small: I.mdiTeddyBear, wall: I.mdiImageFrame,
  rug: I.mdiFloorPlan, block: I.mdiCubeOutline,
};

export const CATEGORY_ORDER: CategoryId[] = ['table', 'sofa', 'bed', 'storage', 'plant', 'light', 'food', 'appliance', 'small', 'wall', 'rug', 'block'];

/** The series' demo room: chosen by the player, else the (non archived) room using most of the series. */
export function demoRoomOf(c: CollectionDef, members: readonly FurnitureDefinition[], usage: UsageIndex, rooms: readonly RoomMeta[]): RoomMeta | undefined {
  const chosen = c.demoRoom ? rooms.find((r) => r.id === c.demoRoom) : undefined;
  if (chosen) return chosen;
  const id = busiestRoom(usage, members.map((d) => d.id));
  return rooms.find((r) => r.id === id && !r.archived);
}

/** A room's cover: custom cover image, then the automatic thumbnail. */
export async function roomCoverUrl(room: { id: string; thumbnail?: string }): Promise<string | undefined> {
  return (room.thumbnail && (await assetUrl(room.thumbnail))) || (await kvGet<string | null>(`thumb:${room.id}`, null)) || undefined;
}

export function FurnitureThumb({ def, variant, size }: { def: FurnitureDefinition; variant?: string; size?: number }) {
  const src = useFurnitureThumb(def, variant, undefined, size);
  return src ? <img src={src} alt="" draggable={false} loading="lazy" /> : <Icon path={I.mdiImageOutline} size={28} />;
}

/**
 * Collection tile: picture first, the name lives in the tooltip. Optional heart, quick place
 * and edit controls; every control is a real button (mouse and touch).
 */
export function CollectionTile({ def, fav, archived, onOpen, onFavorite, onPlace, swatches, children }: {
  def: FurnitureDefinition; fav?: boolean; archived?: boolean;
  onOpen: () => void; onFavorite?: () => void; onPlace?: () => void; swatches?: boolean; children?: preact.ComponentChildren;
}) {
  return (
    <div class={`coll-tile ${archived ? 'is-archived' : ''}`}>
      <button type="button" class="coll-tile-main" onClick={onOpen} aria-label={def.name} data-tip={def.name}>
        <span class="coll-tile-img"><FurnitureThumb def={def} /></span>
        {swatches && def.variants.length > 1 && (
          <span class="coll-swatches" aria-hidden="true">
            {def.variants.slice(0, 6).map((v) => <span key={v.id} style={{ background: v.swatch }} />)}
          </span>
        )}
      </button>
      {onFavorite && (
        <button type="button" class={`coll-fav ${fav ? 'is-on' : ''}`} aria-pressed={!!fav} aria-label={fav ? '取消最愛' : '加入最愛'} onClick={onFavorite}>
          <Icon path={fav ? I.mdiHeart : I.mdiHeartOutline} size={16} />
        </button>
      )}
      {onPlace && (
        <button type="button" class="coll-place" aria-label="在目前房間使用" data-tip="在目前房間使用" onClick={onPlace}>
          <Icon path={I.mdiPlusCircleOutline} size={18} />
        </button>
      )}
      {children}
    </div>
  );
}
