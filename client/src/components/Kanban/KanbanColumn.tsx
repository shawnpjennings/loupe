import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import type { RecentIssue } from '../../lib/api';
import { StatusSectionLabel } from '../shared/StatusSectionLabel';
import { KanbanCard } from './KanbanCard';

interface KanbanColumnProps {
  status: string;
  label: string;
  issues: RecentIssue[];
  thumbnails: Map<string, string | null>;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  showThumbnails: boolean;
}

export function KanbanColumn({
  status,
  label,
  issues,
  thumbnails,
  collapsed,
  onToggleCollapse,
  onEdit,
  onDelete,
  showThumbnails,
}: KanbanColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: status });

  // Lane top-border accent per status (Board design lo-nyb5): in-progress sage,
  // blocked red, open/closed neutral hairline.
  const laneTopClass =
    status === 'in_progress'
      ? 'border-t-status-progress'
      : status === 'blocked'
        ? 'border-t-status-blocked'
        : 'border-t-shell-border-soft';

  // Collapsed: slim vertical bar with rotated label + count
  if (collapsed) {
    return (
      <div
        ref={setNodeRef}
        className={`flex flex-col items-center w-10 shrink-0 rounded-lg border cursor-pointer transition-colors ${
          isOver ? 'border-shell-fg/40 bg-shell-wash' : 'border-shell-border-soft bg-shell-bg'
        }`}
        data-testid={`kanban-column-${status}`}
        onClick={onToggleCollapse}
        title={`Expand ${label}`}
      >
        <div className="px-2 py-2 text-shell-faint hover:text-shell-fg transition-colors">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center gap-2 py-2">
          <span className="text-[10px] font-mono text-shell-faint">{issues.length}</span>
          <span
            className="text-[10px] font-body font-medium text-shell-muted uppercase tracking-wider"
            style={{ writingMode: 'vertical-rl', textOrientation: 'mixed' }}
          >
            {label}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={setNodeRef}
      className={`flex flex-col flex-1 min-w-[180px] transition-colors ${
        isOver ? 'bg-shell-wash/50 rounded-lg' : ''
      }`}
      data-testid={`kanban-column-${status}`}
    >
      {/* Column header — line style per mockup */}
      <div
        className="flex items-center justify-between pb-2 mb-2 px-1"
        data-testid={`kanban-col-head-${status}`}
      >
        <div className="flex items-center gap-2">
          <button
            onClick={onToggleCollapse}
            className="text-shell-faint hover:text-shell-fg transition-colors p-0.5 -ml-1"
            title={`Collapse ${label}`}
            data-testid={`kanban-collapse-${status}`}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <StatusSectionLabel status={status} />
        </div>
        <span
          className="text-[10px] font-mono text-shell-faint"
          data-testid={`kanban-badge-${status}`}
        >
          {issues.length}
        </span>
      </div>

      {/* Cards — lane box with a status-colored top accent (Board design) */}
      <div
        className={`flex-1 overflow-y-auto space-y-2 min-h-[120px] p-2.5 rounded-[10px] border border-shell-border-soft border-t-2 ${laneTopClass} bg-shell-wash scrollbar-hidden`}
        data-testid={`kanban-lane-${status}`}
      >
        <SortableContext items={issues.map((i) => i.id)} strategy={verticalListSortingStrategy}>
          {issues.map((issue) => (
            <KanbanCard
              key={issue.id}
              issue={issue}
              thumbnailUrl={thumbnails.get(issue.id) ?? null}
              onEdit={onEdit}
              onDelete={onDelete}
              showThumbnails={showThumbnails}
            />
          ))}
        </SortableContext>
        {issues.length === 0 && (
          <div
            className="flex items-center justify-center py-4 text-[9px] font-mono uppercase tracking-widest text-shell-faint"
            data-testid={`kanban-empty-${status}`}
          >
            — empty —
          </div>
        )}
      </div>
    </div>
  );
}
