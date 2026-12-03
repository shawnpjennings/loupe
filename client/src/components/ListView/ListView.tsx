import { useState, useCallback, useMemo } from 'react';
import { useBeadsSDK } from '../../hooks/useBeadsSDK';
import { updateBead } from '../../lib/api';
import type { RecentIssue } from '../../lib/api';
import { EpicGroup } from '../Sidebar/EpicGroup';
import { buildEpicTree } from '../../lib/epicTree';
import { copyToClipboard } from '../../lib/copy-to-clipboard';
import { SortOptionsRow } from '../shared/SortOptionsRow';
import { StatusGlyph } from '../shared/StatusGlyph';
import { beadStatusGlyphClass, formatBeadStatus } from '../../lib/beadStatus';

type SortField = 'id' | 'title' | 'status' | 'priority' | 'type' | 'updated' | 'epic';
type SortDir = 'asc' | 'desc';

/** Dimensions = the table's sortable columns (lo-aowh). Order matches the
 *  SORT SegDropdown menu; each row's checkbox toggles that column's visibility. */
const COLUMN_DIMS: { key: SortField; label: string }[] = [
  { key: 'type', label: 'TYPE' },
  { key: 'priority', label: 'PRIORITY' },
  { key: 'status', label: 'STATUS' },
  { key: 'title', label: 'TITLE' },
  { key: 'id', label: 'ID' },
  { key: 'updated', label: 'DATE' },
];
/** SORT menu options = the columns plus EPIC. EPIC is a grouping dimension, not
 *  a hideable column: selecting it groups children under their parent epic
 *  (the old "By Epic" view, now folded into the SORT dropdown — the standalone
 *  By Status/By Epic toggle was removed). `noCheck` hides its visibility box. */
const SORT_DIMS: { key: SortField; label: string; noCheck?: boolean }[] = [
  ...COLUMN_DIMS,
  { key: 'epic', label: 'EPIC', noCheck: true },
];
const COLVIS_STORAGE = 'loupe-listview-colvis';
function loadColVis(): Record<SortField, boolean> {
  const all = Object.fromEntries(COLUMN_DIMS.map((c) => [c.key, true])) as Record<
    SortField,
    boolean
  >;
  try {
    const raw = localStorage.getItem(COLVIS_STORAGE);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<SortField, boolean>>;
      for (const c of COLUMN_DIMS)
        if (typeof parsed[c.key] === 'boolean') all[c.key] = parsed[c.key]!;
    }
  } catch {
    /* localStorage unavailable / bad JSON — all columns visible */
  }
  return all;
}

/** Compact date for the table; full timestamp shown on hover. */
function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toISOString().slice(0, 10); // YYYY-MM-DD
}

const STATUS_ORDER: Record<string, number> = {
  open: 0,
  in_progress: 1,
  blocked: 2,
  closed: 3,
};

const PRIORITY_LABELS: Record<string, string> = {
  '0': 'P0',
  '1': 'P1',
  '2': 'P2',
  '3': 'P3',
  '4': 'P4',
};

/** Priority → token-colored dot (DESIGN.md: priority is a fixed-shape dot, never
 *  raw palette text). P4 is colorless-on-purpose, so an outline rather than a fill. */
const PRIORITY_DOT: Record<string, string> = {
  '0': 'bg-priority-critical',
  '1': 'bg-priority-high',
  '2': 'bg-priority-medium',
  '3': 'bg-priority-low',
};
/** Priority → token text color, for the small P-label and the bulk buttons. */
const PRIORITY_TEXT: Record<string, string> = {
  '0': 'text-priority-critical',
  '1': 'text-priority-high',
  '2': 'text-priority-medium',
  '3': 'text-priority-low',
  '4': 'text-shell-muted',
};

/** Status filter chips (lo-eadm). `all` clears the status filter. */
const STATUS_CHIPS: { key: string; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'in_progress', label: 'Active' },
  { key: 'blocked', label: 'Blocked' },
  { key: 'closed', label: 'Done' },
];

/** A token-colored priority dot. P4 (no entry) renders as a faint outline. */
function PriorityDot({ priority }: { priority: string }) {
  const fill = PRIORITY_DOT[priority];
  return (
    <span
      className={`inline-block w-2 h-2 rounded-full shrink-0 ${
        fill ?? 'border border-shell-faint'
      }`}
      title={`${PRIORITY_LABELS[priority] ?? `P${priority}`}`}
      data-testid={`list-priority-dot-${priority}`}
    />
  );
}

interface ListViewProps {
  onSelectBead?: (beadId: string) => void;
  workspaceName?: string;
}

export function ListView({ onSelectBead, workspaceName }: ListViewProps) {
  const { issues, isLive, refresh } = useBeadsSDK(100, true);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('priority');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const filteredIssues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return issues.filter((i) => {
      if (statusFilter !== 'all' && i.status !== statusFilter) return false;
      if (!q) return true;
      return (
        i.id.toLowerCase().includes(q) ||
        i.title.toLowerCase().includes(q) ||
        i.labels?.some((l) => l.toLowerCase().includes(q))
      );
    });
  }, [issues, searchQuery, statusFilter]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyId = useCallback(async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (await copyToClipboard(id)) {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    }
  }, []);
  const [bulkAction, setBulkAction] = useState<'priority' | 'close' | null>(null);
  const [noteText, setNoteText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [colVis, setColVis] = useState<Record<SortField, boolean>>(loadColVis);
  // EPIC is a grouping dimension: selecting it in the SORT dropdown renders the
  // parent-grouped tree instead of the flat table (replaces the old toggle).
  const groupByEpic = sortField === 'epic';
  // The active sort dimension's column always renders (its glyph is ▼/▲, which
  // implies "shown"); switching the sort away restores its remembered ▢/■ state.
  const effectiveColVis = { ...colVis, [sortField]: true };

  const toggleCol = useCallback((key: SortField) => {
    setColVis((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(COLVIS_STORAGE, JSON.stringify(next));
      } catch {
        /* non-fatal — column visibility just won't persist */
      }
      return next;
    });
  }, []);

  const handleSort = useCallback(
    (field: SortField) => {
      // Call each setter once at the event-handler top level. Scheduling
      // setSortDir from inside the setSortField updater double-fired it under
      // React StrictMode (updater double-invoke), cancelling the toggle.
      if (sortField === field) {
        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortField(field);
        // Dates read best newest-first on first click; everything else ascending.
        setSortDir(field === 'updated' ? 'desc' : 'asc');
      }
    },
    [sortField],
  );

  const sorted = useMemo(() => {
    const items = [...filteredIssues];
    items.sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        // String comparators are null-guarded — a single undefined field (e.g.
        // a bead missing `type`) would otherwise throw undefined.localeCompare
        // and crash the whole view (lo-g2y3).
        case 'id':
          cmp = (a.id ?? '').localeCompare(b.id ?? '');
          break;
        case 'title':
          cmp = (a.title ?? '').localeCompare(b.title ?? '');
          break;
        case 'status':
          cmp = (STATUS_ORDER[a.status] ?? 99) - (STATUS_ORDER[b.status] ?? 99);
          break;
        case 'priority':
          cmp = Number(a.priority) - Number(b.priority);
          break;
        case 'type':
          cmp = (a.type ?? '').localeCompare(b.type ?? '');
          break;
        case 'updated':
          cmp = (a.updated_at ?? '').localeCompare(b.updated_at ?? '');
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return items;
  }, [filteredIssues, sortField, sortDir]);

  const epicTree = useMemo(() => buildEpicTree(sorted), [sorted]);

  const toggleSelect = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    setSelected((prev) => {
      if (prev.size === sorted.length) return new Set();
      return new Set(sorted.map((i) => i.id));
    });
  }, [sorted]);

  const resetBulk = useCallback(() => {
    setBulkAction(null);
    setNoteText('');
  }, []);

  /** Close every selected bead, optionally stamping a shared note (e.g. "Closed after review"). */
  const handleBulkCloseWithNote = useCallback(async () => {
    setIsSubmitting(true);
    try {
      const note = noteText.trim();
      // Append, never replace: a close note must not wipe the bead's existing notes (lo-uoxg).
      const fields = note ? { status: 'closed', append_notes: note } : { status: 'closed' };
      await Promise.all([...selected].map((id) => updateBead(id, fields)));
      setSelected(new Set());
      resetBulk();
      refresh();
    } finally {
      setIsSubmitting(false);
    }
  }, [selected, noteText, refresh, resetBulk]);

  /** Set every selected bead's priority. */
  const handleBulkPriority = useCallback(
    async (priority: number) => {
      setIsSubmitting(true);
      try {
        await Promise.all([...selected].map((id) => updateBead(id, { priority })));
        setSelected(new Set());
        resetBulk();
        refresh();
      } finally {
        setIsSubmitting(false);
      }
    },
    [selected, refresh, resetBulk],
  );

  const renderEpicRow = useCallback(
    (issue: RecentIssue): React.ReactNode => {
      return (
        <div
          className="flex items-center gap-3 px-3 py-1.5 rounded hover:bg-shell-wash cursor-pointer"
          data-testid={`bead-row-${issue.id}`}
          onClick={() => onSelectBead?.(issue.id)}
        >
          <PriorityDot priority={issue.priority} />
          <span className="text-xs font-mono text-loupe-accent flex-shrink-0 w-24 truncate">
            {issue.id}
          </span>
          <span className="text-sm font-body text-loupe-text truncate flex-1">{issue.title}</span>
          <span className="flex items-center gap-1.5 w-24 flex-shrink-0 justify-end">
            <StatusGlyph status={issue.status} size={13} />
            <span className={`text-xs font-mono ${beadStatusGlyphClass(issue.status)}`}>
              {formatBeadStatus(issue.status)}
            </span>
          </span>
        </div>
      );
    },
    [onSelectBead],
  );

  const SortHeader = ({ field, label }: { field: SortField; label: string }) => (
    <th
      className="px-3 py-2 text-left text-[10px] font-body font-medium text-loupe-muted uppercase tracking-wider cursor-pointer hover:text-loupe-accent select-none"
      onClick={() => handleSort(field)}
    >
      {label}
      {sortField === field && (
        <span className="ml-1 text-loupe-accent">{sortDir === 'asc' ? '▲' : '▼'}</span>
      )}
    </th>
  );

  return (
    <div
      className="relative h-full min-h-0 flex flex-col overflow-hidden p-4"
      data-testid="list-view"
    >
      {/* Registration corner marks removed here (lo-5zh0) — the Table fills its
          corners with content, so the jeweler motif collided with the workspace
          name, EPIC toggle, and footer. CanvasPanel keeps its marks. */}
      {/* Header (lo-xwj0): count + workspace on the LEFT; the inline sort row
          (replacing the SORT/FILTER dropdowns) on the right. The Table has no
          filter-values row — its column headers cover that. */}
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2 shrink-0" data-testid="table-workspace">
          {workspaceName && (
            <span className="text-lg font-body font-bold text-loupe-accent uppercase truncate">
              {workspaceName}
            </span>
          )}
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${isLive ? 'bg-status-progress' : 'bg-loupe-accent'}`}
            title={isLive ? 'Live updates active' : 'Polling every 15s'}
            data-testid="table-live-indicator"
          />
          <span className="text-xs font-mono text-loupe-muted shrink-0">
            {sorted.length} issues
          </span>
        </div>
        <SortOptionsRow
          options={SORT_DIMS.map((c) => ({ value: c.key, label: c.label, noColumn: c.noCheck }))}
          sortField={sortField}
          sortDir={sortDir}
          colVis={colVis}
          onSort={handleSort}
          onToggleCol={toggleCol}
          className="justify-end"
          testId="list-sort"
        />
      </div>

      {/* Status filter chips (lo-eadm) — narrow the rows to one status; All clears. */}
      <div className="flex items-center gap-1.5 mb-3 flex-wrap" data-testid="list-status-chips">
        {STATUS_CHIPS.map((chip) => {
          const active = statusFilter === chip.key;
          return (
            <button
              key={chip.key}
              type="button"
              onClick={() => setStatusFilter(chip.key)}
              aria-pressed={active}
              data-testid={`list-chip-${chip.key}`}
              className={`px-2.5 py-1 rounded-full text-[10px] font-mono uppercase tracking-wider border transition-colors ${
                active
                  ? 'bg-loupe-accent text-shell-inv border-loupe-accent'
                  : 'border-shell-border-soft text-shell-muted hover:text-shell-fg hover:border-loupe-accent'
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {/* Search covers id/title/label; value-filtering in the Table is via the
          column headers, not a filter row (lo-xwj0). */}
      <div className="relative mb-3">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search id or title..."
          className="w-full px-3 py-1.5 pr-7 text-sm font-body bg-loupe-bg border border-loupe-border rounded text-loupe-text placeholder:text-loupe-muted/50 outline-none focus:border-loupe-accent"
          data-testid="list-search-input"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-loupe-muted hover:text-loupe-text text-xs"
            title="Clear search"
            data-testid="list-search-clear"
          >
            ✕
          </button>
        )}
      </div>

      {/* Bulk action bar */}
      {selected.size > 0 && (
        <div
          className="flex items-center gap-2 mb-3 px-3 py-2 bg-loupe-accent/10 border border-loupe-accent/30 rounded"
          data-testid="bulk-action-bar"
        >
          <span className="text-xs font-mono text-loupe-accent">{selected.size} selected</span>
          <div className="flex-1" />
          {bulkAction === 'priority' ? (
            <div className="flex items-center gap-2" data-testid="bulk-priority-picker">
              <span className="text-xs font-body text-loupe-muted uppercase tracking-wider">
                Set priority
              </span>
              {[0, 1, 2, 3].map((p) => (
                <button
                  key={p}
                  onClick={() => handleBulkPriority(p)}
                  disabled={isSubmitting}
                  className={`px-2.5 py-1 text-xs font-mono rounded border border-loupe-border hover:border-loupe-accent transition-colors disabled:opacity-50 ${PRIORITY_TEXT[String(p)] ?? 'text-shell-muted'}`}
                  data-testid={`bulk-priority-p${p}`}
                >
                  P{p}
                </button>
              ))}
              <button
                onClick={resetBulk}
                className="px-2 py-1 text-xs text-loupe-muted hover:text-loupe-text uppercase tracking-wider"
                data-testid="bulk-priority-cancel"
              >
                Cancel
              </button>
            </div>
          ) : bulkAction === 'close' ? (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Closing note (optional, e.g., 'Closed after review')"
                className="px-2 py-1 text-xs font-body bg-loupe-bg border border-loupe-border rounded text-loupe-text placeholder:text-loupe-muted/50 w-64"
                data-testid="bulk-note-input"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isSubmitting) handleBulkCloseWithNote();
                }}
              />
              <button
                onClick={handleBulkCloseWithNote}
                disabled={isSubmitting}
                className="px-3 py-1 text-xs font-body bg-loupe-accent text-loupe-bg rounded hover:opacity-90 disabled:opacity-50 uppercase tracking-wider"
                data-testid="bulk-close-confirm"
              >
                {isSubmitting ? 'Closing...' : `Close ${selected.size}`}
              </button>
              <button
                onClick={resetBulk}
                className="px-2 py-1 text-xs text-loupe-muted hover:text-loupe-text uppercase tracking-wider"
              >
                Cancel
              </button>
            </div>
          ) : (
            <>
              <button
                onClick={() => setBulkAction('priority')}
                className="px-3 py-1 text-xs font-body text-loupe-text border border-loupe-border rounded hover:border-loupe-accent hover:text-loupe-accent transition-colors uppercase tracking-wider"
                data-testid="bulk-change-priority"
              >
                Change Priority
              </button>
              <button
                onClick={() => setBulkAction('close')}
                className="px-3 py-1 text-xs font-body text-loupe-text border border-loupe-border rounded hover:border-loupe-accent hover:text-loupe-accent transition-colors uppercase tracking-wider"
                data-testid="bulk-close"
              >
                Close with Note
              </button>
              <button
                onClick={() => setSelected(new Set())}
                className="px-2 py-1 text-xs text-loupe-muted hover:text-loupe-text"
              >
                Clear
              </button>
            </>
          )}
        </div>
      )}

      {/* Flat table by default; SORT=EPIC renders the parent-grouped tree. */}
      {!groupByEpic ? (
        <div className="flex-1 min-h-0 overflow-auto scrollbar-hidden">
          <table className="w-full border-collapse" data-testid="list-table">
            <thead className="sticky top-0 bg-loupe-surface z-10">
              <tr className="border-b border-loupe-border">
                <th className="px-3 py-2 w-8">
                  <input
                    type="checkbox"
                    checked={selected.size === sorted.length && sorted.length > 0}
                    onChange={toggleAll}
                    className="accent-loupe-accent"
                    data-testid="select-all"
                  />
                </th>
                {effectiveColVis.id && <SortHeader field="id" label="ID" />}
                {effectiveColVis.title && <SortHeader field="title" label="Title" />}
                {effectiveColVis.status && <SortHeader field="status" label="Status" />}
                {effectiveColVis.priority && <SortHeader field="priority" label="Priority" />}
                {effectiveColVis.type && <SortHeader field="type" label="Type" />}
                {effectiveColVis.updated && <SortHeader field="updated" label="Updated" />}
              </tr>
            </thead>
            <tbody>
              {sorted.map((issue) => (
                <tr
                  key={issue.id}
                  className={`border-b border-loupe-border/50 hover:bg-loupe-border/20 cursor-pointer transition-colors ${
                    selected.has(issue.id) ? 'bg-loupe-accent/5' : ''
                  }`}
                  data-testid={`list-row-${issue.id}`}
                >
                  <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={selected.has(issue.id)}
                      onChange={() => toggleSelect(issue.id)}
                      className="accent-loupe-accent"
                    />
                  </td>
                  {effectiveColVis.id && (
                    <td
                      className="px-3 py-2 whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={(e) => void handleCopyId(issue.id, e)}
                        className="text-xs font-mono text-loupe-accent hover:underline whitespace-nowrap"
                        data-testid={`list-copy-id-${issue.id}`}
                        title={`Click to copy ${issue.id}`}
                      >
                        {copiedId === issue.id ? 'Copied!' : issue.id}
                      </button>
                    </td>
                  )}
                  {effectiveColVis.title && (
                    <td
                      className="px-3 py-2 text-sm font-body text-loupe-text max-w-md truncate"
                      onClick={() => onSelectBead?.(issue.id)}
                    >
                      {issue.title}
                    </td>
                  )}
                  {effectiveColVis.status && (
                    <td className="px-3 py-2">
                      <span className="inline-flex items-center gap-2">
                        <StatusGlyph status={issue.status} size={13} />
                        <span className={`text-xs font-mono ${beadStatusGlyphClass(issue.status)}`}>
                          {formatBeadStatus(issue.status)}
                        </span>
                      </span>
                    </td>
                  )}
                  {effectiveColVis.priority && (
                    <td className="px-3 py-2">
                      <span className="inline-flex items-center gap-2">
                        <PriorityDot priority={issue.priority} />
                        <span
                          className={`text-xs font-mono ${PRIORITY_TEXT[issue.priority] ?? 'text-shell-muted'}`}
                        >
                          {PRIORITY_LABELS[issue.priority] ?? `P${issue.priority}`}
                        </span>
                      </span>
                    </td>
                  )}
                  {effectiveColVis.type && (
                    <td className="px-3 py-2 text-xs font-mono text-loupe-muted capitalize">
                      {issue.type}
                    </td>
                  )}
                  {effectiveColVis.updated && (
                    <td
                      className="px-3 py-2 text-xs font-mono text-loupe-muted whitespace-nowrap"
                      data-testid={`list-updated-${issue.id}`}
                      title={issue.updated_at ?? ''}
                    >
                      {formatShortDate(issue.updated_at)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>

          {sorted.length === 0 && (
            <div className="flex items-center justify-center py-12 text-loupe-muted font-body text-sm">
              No issues found
            </div>
          )}
        </div>
      ) : (
        <div
          className="flex-1 min-h-0 overflow-auto scrollbar-hidden p-2 space-y-2"
          data-testid="list-view-by-epic"
        >
          {epicTree.epics.map((group) => (
            <EpicGroup
              key={group.epic.id}
              data={group}
              hideClosedByDefault
              renderChild={(child) => renderEpicRow(child)}
            />
          ))}
          {epicTree.loose.length > 0 && epicTree.epics.length > 0 && (
            <div className="border-t border-loupe-border my-3" data-testid="list-loose-divider" />
          )}
          {epicTree.loose.map((bead) => (
            <div key={bead.id}>{renderEpicRow(bead)}</div>
          ))}
          {epicTree.epics.length === 0 && epicTree.loose.length === 0 && (
            <div className="flex items-center justify-center py-12 text-loupe-muted font-body text-sm">
              No issues found
            </div>
          )}
        </div>
      )}

      {/* Footer — sort summary + total (lo-eadm). */}
      <div
        className="flex items-center justify-between gap-3 pt-2 mt-1 text-[10px] font-mono uppercase tracking-wider text-shell-faint"
        data-testid="list-footer"
      >
        <span>
          Sorted by {sortField} {sortDir === 'asc' ? '▲' : '▼'}
          {statusFilter !== 'all' ? ` · ${statusFilter.replace(/_/g, ' ')}` : ''}
        </span>
        <span>Loupe · {issues.length} beads</span>
      </div>
    </div>
  );
}
