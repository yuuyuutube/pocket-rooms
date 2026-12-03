import { useRef, useState } from 'preact/hooks';
import { useDismiss, useStudio } from './hooks';
import { IconButton, Icon, Segmented } from './components/controls';
import { dialogs } from './components/overlays';
import * as I from './icons';
import { RoomPanel } from './RoomPanel';

export function TopBar({ onWorld, onLab }: { onWorld: () => void; onLab: () => void }) {
  const [s, studio] = useStudio();
  const [panel, setPanel] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLDivElement>(null);
  useDismiss(panel, panelRef, () => setPanel(false), btnRef);

  const rename = async () => {
    const name = await dialogs.prompt({ value: s.room.name, ok: '好' });
    if (name) studio.rename(name);
  };

  if (s.sandbox) return <SandboxBar />;

  const saveIcon = s.save === 'error' ? I.mdiCloudAlertOutline : s.save === 'saved' ? I.mdiCloudCheckOutline : I.mdiCloudSyncOutline;
  const saveLabel = s.save === 'error' ? '儲存失敗，點一下重試' : s.save === 'saved' ? '已儲存' : '儲存中';

  return (
    <div class="topbar">
      <div class="bar-group">
        <IconButton icon={I.mdiHomeHeart} label="我的房間們" onClick={onWorld} />
        <button type="button" class="room-name" onClick={rename} data-tip="重新命名" aria-label="重新命名">
          {s.room.name}
        </button>
        <button
          type="button"
          class={`save-dot save-${s.save}`}
          aria-label={saveLabel}
          data-tip={saveLabel}
          onClick={() => void studio.saveNow()}
        >
          <Icon path={saveIcon} size={20} />
        </button>
      </div>
      <div class="bar-group">
        {s.mode === 'edit' && (
          <>
            <IconButton icon={I.mdiUndoVariant} label="復原 (Ctrl+Z)" disabled={!s.canUndo} onClick={() => studio.undo()} />
            <IconButton icon={I.mdiRedoVariant} label="重做 (Ctrl+Shift+Z)" disabled={!s.canRedo} onClick={() => studio.redo()} />
            <span class="bar-sep" />
          </>
        )}
        <Segmented
          label="模式"
          value={s.mode}
          onChange={(m) => studio.setMode(m)}
          options={[
            { value: 'edit', icon: I.mdiPencil, label: '編輯' },
            { value: 'view', icon: I.mdiEye, label: '瀏覽' },
          ]}
        />
        <IconButton icon={I.mdiCamera} label="拍照" onClick={() => studio.setPhoto(true)} />
        <IconButton icon={I.mdiHammerWrench} label="家具工坊 FURNITURE LAB" onClick={onLab} />
        <div ref={btnRef} class="pop-anchor">
          <IconButton icon={I.mdiTune} label="房間設定" active={panel} onClick={() => setPanel(!panel)} />
          {panel && (
            <div ref={panelRef} class="popover pop-right">
              <RoomPanel />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Lab test room bar: scenes, undo / redo, view mode and the way back to the lab. Nothing here is saved. */
function SandboxBar() {
  const [s, studio] = useStudio();
  const ctl = studio.sandboxControl;
  return (
    <div class="topbar is-sandbox">
      <div class="bar-group">
        <IconButton icon={I.mdiArrowLeft} label="回到家具工坊" onClick={() => ctl?.back()} />
        <span class="sandbox-badge" data-tip="測試室不會儲存任何變更"><Icon path={I.mdiTestTube} size={20} /></span>
        {ctl && (
          <Segmented
            label="測試場景"
            value={s.sandbox!.scene}
            onChange={(id) => ctl.switchTo(id)}
            options={ctl.scenes.map((x) => ({ value: x.id, text: x.id, label: `場景 ${x.id}：${x.name}` }))}
          />
        )}
      </div>
      <div class="bar-group">
        {s.mode === 'edit' && (
          <>
            <IconButton icon={I.mdiUndoVariant} label="復原 (Ctrl+Z)" disabled={!s.canUndo} onClick={() => studio.undo()} />
            <IconButton icon={I.mdiRedoVariant} label="重做 (Ctrl+Shift+Z)" disabled={!s.canRedo} onClick={() => studio.redo()} />
            <span class="bar-sep" />
          </>
        )}
        <Segmented
          label="模式"
          value={s.mode}
          onChange={(m) => studio.setMode(m)}
          options={[
            { value: 'edit', icon: I.mdiPencil, label: '編輯' },
            { value: 'view', icon: I.mdiEye, label: '瀏覽' },
          ]}
        />
        <IconButton icon={I.mdiRestore} label="重設這個場景" onClick={() => ctl?.switchTo(s.sandbox!.scene)} />
      </div>
    </div>
  );
}
