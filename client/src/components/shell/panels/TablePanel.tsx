import { Panel } from '../Panel';
import { ListView } from '../../ListView/ListView';

interface TablePanelProps {
  workspaceName?: string;
  onSelectBead: (id: string) => void;
}

/** The Table as its own panel (lo-41lp — previously a shared content slot). */
export function TablePanel({ workspaceName, onSelectBead }: TablePanelProps) {
  return (
    <Panel title="Table" testId="table-panel">
      <div className="flex-1 min-h-0 overflow-hidden">
        <ListView onSelectBead={onSelectBead} workspaceName={workspaceName} />
      </div>
    </Panel>
  );
}
