import { Panel } from '../Panel';
import { KanbanBoard } from '../../Kanban/KanbanBoard';

interface KanbanPanelProps {
  onSelectBead: (id: string) => void;
}

/** The Kanban board as its own panel (lo-41lp — previously a shared content slot). */
export function KanbanPanel({ onSelectBead }: KanbanPanelProps) {
  return (
    <Panel title="Kanban" testId="kanban-panel">
      <div className="flex-1 min-h-0 overflow-hidden">
        <KanbanBoard onSelectBead={onSelectBead} />
      </div>
    </Panel>
  );
}
