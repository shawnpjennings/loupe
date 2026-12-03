import { Panel } from '../Panel';
import { MissionControl } from '../../MissionControl/MissionControl';

interface MissionPanelProps {
  onSelectBead: (id: string) => void;
}

/** Mission Control as its own panel (lo-41lp — replaces the shared content slot and the separate full-width Mission view). */
export function MissionPanel({ onSelectBead }: MissionPanelProps) {
  return (
    <Panel title="Mission" testId="mission-panel">
      <div className="flex-1 min-h-0 overflow-hidden">
        <MissionControl onSelectBead={onSelectBead} />
      </div>
    </Panel>
  );
}
