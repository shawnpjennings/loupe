import { Panel } from '../Panel';
import { RecentIssues } from '../../Sidebar/RecentIssues';
import type { RecentIssue } from '../../../lib/api';

interface BeadListPanelProps {
  /** Owned by App so the header's live dot works with this panel hidden (lo-2yj6, lo-75f7). */
  issues: RecentIssue[];
  loading: boolean;
  error: string | null;
  onSelectBead: (id: string, preview?: RecentIssue) => void;
  hidden?: boolean;
}

export function BeadListPanel({
  issues,
  loading,
  error,
  onSelectBead,
  hidden,
}: BeadListPanelProps) {
  // The workspace selector moved to the app header (lo-2yj6).
  return (
    <Panel title="List" testId="sidebar" hidden={hidden}>
      {/* Scroll context for the bead list — By Epic has no per-section scroll
          of its own, so without this the epic tree overflows the panel. (lo-pad1) */}
      <div
        className="flex-1 min-h-0 overflow-y-auto scrollbar-hidden"
        data-testid="bead-list-scroll"
      >
        <RecentIssues onSelectBead={onSelectBead} issues={issues} loading={loading} error={error} />
      </div>
    </Panel>
  );
}
