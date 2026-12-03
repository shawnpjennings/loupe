// client/src/components/Sidebar/EpicGroup.tsx
import { useState } from 'react';
import type { RecentIssue } from '../../lib/api';
import type { EpicGroup as EpicGroupData } from '../../lib/epicTree';
import { IconTypeEpic } from '../../icons/tabler-types';

interface Props {
  data: EpicGroupData;
  onSelectBead?: (id: string) => void;
  /** When true (sidebar density), hide closed children behind a 'Show closed' toggle. */
  hideClosedByDefault: boolean;
  /** Render one row for a child. Shared between sidebar and ListView. */
  renderChild: (issue: RecentIssue) => React.ReactNode;
}

export function EpicGroup({
  data,
  onSelectBead: _onSelectBead,
  hideClosedByDefault,
  renderChild,
}: Props) {
  const initialOpen = data.epic.status === 'open' || data.epic.status === 'in_progress';
  const [open, setOpen] = useState(initialOpen);
  const [showClosed, setShowClosed] = useState(!hideClosedByDefault);

  const total = data.children.length;
  const closedCount = data.children.filter((c) => c.status === 'closed').length;
  const doneCount = closedCount;
  const visibleChildren = showClosed
    ? data.children
    : data.children.filter((c) => c.status !== 'closed');

  return (
    <div className="mb-2" data-testid={`epic-group-${data.epic.id}`}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-2 px-2 py-1 text-left rounded hover:bg-loupe-accent/10"
        data-testid={`epic-header-${data.epic.id}`}
        aria-expanded={open}
      >
        <span
          className={`shrink-0 transition-colors ${open ? 'text-loupe-accent' : 'text-loupe-muted'}`}
          data-testid={`epic-shield-${data.epic.id}`}
          title={open ? 'Collapse epic' : 'Expand epic'}
        >
          <IconTypeEpic size={14} />
        </span>
        {/* Epic anchor: show the epic's own bead ID (it is the parent of the
            children below), larger + bolder than child IDs (lo-5czm). */}
        <span
          className="text-[11px] font-mono font-bold uppercase px-1 py-0.5 rounded bg-loupe-accent/20 text-loupe-accent"
          data-testid={`epic-id-${data.epic.id}`}
          title={`Epic ${data.epic.id}`}
        >
          {data.epic.id}
        </span>
        <span className="text-[9px] font-mono px-1 py-0.5 rounded bg-loupe-slate text-loupe-muted">
          P{data.epic.priority}
        </span>
        <span className="text-xs font-body text-loupe-text truncate flex-1">{data.epic.title}</span>
        <span className="text-[10px] font-mono text-loupe-muted">
          {doneCount}/{total} done
        </span>
      </button>

      {open && (
        <div className="ml-5 mt-1" data-testid={`epic-children-${data.epic.id}`}>
          {visibleChildren.map((child) => (
            <div key={child.id}>{renderChild(child)}</div>
          ))}
          {hideClosedByDefault && closedCount > 0 && !showClosed && (
            <button
              type="button"
              onClick={() => setShowClosed(true)}
              className="ml-2 mt-1 text-[10px] font-body text-loupe-muted hover:text-loupe-accent"
              data-testid={`show-closed-${data.epic.id}`}
            >
              Show closed ({closedCount})
            </button>
          )}
          {open && total === 0 && (
            <p className="ml-2 text-[10px] font-body text-loupe-muted/60 italic">No children</p>
          )}
        </div>
      )}
    </div>
  );
}
