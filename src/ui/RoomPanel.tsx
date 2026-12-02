import { ENGINE } from '../engine/config';
import { useStudio } from './hooks';
import { Stepper, Swatches, Toggle } from './components/controls';
import * as I from './icons';

export const ROOM_BACKGROUNDS = [
  '#f7e4d4', '#fbe3e8', '#e6f1ec', '#e3edf7', '#efe8f7', '#fdf3d6', '#f2f2f2', '#3e3a4f',
];

export function RoomPanel() {
  const [s, studio] = useStudio();
  const { room } = s;
  return (
    <div class="room-panel">
      <div class="row">
        <Stepper icon={I.isoWidth} label="寬" value={room.size.w} min={ENGINE.minRoomSize} max={ENGINE.maxRoomSize} onChange={(w) => void studio.resize(w, room.size.d)} />
        <Stepper icon={I.isoDepth} label="深" value={room.size.d} min={ENGINE.minRoomSize} max={ENGINE.maxRoomSize} onChange={(d) => void studio.resize(room.size.w, d)} />
      </div>
      <div class="row">
        <Toggle icon={I.isoLeftWall} stroke label="左牆" on={room.wallData.left.visible} onChange={(v) => studio.setWallVisible('left', v)} />
        <Toggle icon={I.isoRightWall} stroke label="右牆" on={room.wallData.right.visible} onChange={(v) => studio.setWallVisible('right', v)} />
        <Toggle icon={s.showGrid ? I.mdiGrid : I.mdiGridOff} label="格線 (G)" on={s.showGrid} onChange={() => studio.toggleGrid()} />
      </div>
      <div class="row">
        <Swatches
          label="背景"
          value={room.environmentSettings.background}
          onChange={(c) => studio.setBackground(c)}
          colors={ROOM_BACKGROUNDS.map((c) => ({ id: c, color: c }))}
        />
      </div>
    </div>
  );
}
