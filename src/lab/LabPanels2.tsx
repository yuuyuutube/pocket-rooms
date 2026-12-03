/** Lab panels: spatial tabs (STAGE 3.2), advanced settings and later stages' panels. */
import type { FurnitureDefinition } from '../model/types';
import { Toggle } from '../ui/components/controls';
import * as I from '@mdi/js';
import { Group, Row } from './fields';
import type { PanelProps, PanelTab } from './LabPanels';
import { CharacterGroup, CollisionPanel, PlacementPanel, SurfacesPanel, VariantsPanel } from './LabSpatial';
import { MaterialPanel } from './LabMaterial';

export const EXTRA_TABS: Array<{ id: PanelTab; icon: string; label: string; when?: (d: FurnitureDefinition) => boolean }> = [
  { id: 'placement', icon: I.mdiCursorMove, label: '擺放規則' },
  { id: 'collision', icon: I.mdiCubeScan, label: '碰撞體積', when: (d) => d.placementType !== 'rug' },
  { id: 'surfaces', icon: I.mdiLayersTripleOutline, label: '承載面', when: (d) => d.placementType !== 'rug' },
  { id: 'variants', icon: I.mdiPaletteSwatchOutline, label: '變體' },
  { id: 'advanced', icon: I.mdiCogOutline, label: '進階' },
];

export function ExtraPanels(p: PanelProps) {
  if (p.work.kind !== 'furniture') return <MaterialPanel {...p} />;
  const def = p.work.data as FurnitureDefinition;
  switch (p.tab) {
    case 'placement': return <PlacementPanel {...p} def={def} />;
    case 'collision': return <CollisionPanel {...p} def={def} />;
    case 'surfaces': return <SurfacesPanel {...p} def={def} />;
    case 'variants': return <VariantsPanel {...p} def={def} />;
    case 'advanced': return <AdvancedPanel {...p} def={def} />;
    default: return null;
  }
}

function AdvancedPanel(p: PanelProps & { def: FurnitureDefinition }) {
  const { def, updateDef } = p;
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
      <CharacterGroup {...p} />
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
