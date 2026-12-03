/** Lab panels: advanced settings (and later stages' panels). */
import type { FurnitureDefinition } from '../model/types';
import { Toggle } from '../ui/components/controls';
import * as I from '@mdi/js';
import { Group, Row } from './fields';
import type { PanelProps, PanelTab } from './LabPanels';

export const EXTRA_TABS: Array<{ id: PanelTab; icon: string; label: string; when?: (d: FurnitureDefinition) => boolean }> = [
  { id: 'advanced', icon: I.mdiCogOutline, label: '進階' },
];

export function ExtraPanels(p: PanelProps) {
  if (p.work.kind !== 'furniture') return <div class="lab-panel-body"><p class="lab-hint">地板與壁紙工坊尚未完成。</p></div>;
  const def = p.work.data as FurnitureDefinition;
  if (p.tab === 'advanced') return <AdvancedPanel {...p} def={def} />;
  return null;
}

function AdvancedPanel({ def, updateDef }: PanelProps & { def: FurnitureDefinition }) {
  return (
    <>
      <Group title="陰影" icon={I.mdiBoxShadow}>
        <Row>
          <Toggle on={def.shadow !== false} icon={I.mdiBoxShadow} label="地面接觸陰影" onChange={(on) => updateDef((d) => {
            const n = { ...d };
            if (on) delete n.shadow; else n.shadow = false;
            return n;
          })} />
        </Row>
      </Group>
      <Group title="資料" icon={I.mdiDatabaseOutline}>
        <dl class="lab-meta">
          <dt>ID</dt><dd>{def.id}</dd>
          <dt>版本</dt><dd>{def.schemaVersion}</dd>
          <dt>建立</dt><dd>{new Date(def.createdAt).toLocaleString()}</dd>
          <dt>修改</dt><dd>{new Date(def.updatedAt).toLocaleString()}</dd>
        </dl>
      </Group>
    </>
  );
}
