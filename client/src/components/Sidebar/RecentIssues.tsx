import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { BeadPopout } from './BeadPopout';
import { SortOptionsRow } from '../shared/SortOptionsRow';
import { FilterValuesRow } from '../shared/FilterValuesRow';
import {
  SORT_DIMENSIONS,
  dimensionValues,
  issueDimValue,
  isGroupedDimension,
  groupSections,
  sortByDimension,
  type SortField,
} from '../../lib/beadDimensions';
import { EpicGroup } from './EpicGroup';
import { buildEpicTree } from '../../lib/epicTree';
import { StatusGlyph } from '../shared/StatusGlyph';
import { formatBeadStatus } from '../../lib/beadStatus';
import { TYPE_TABLER_ICONS } from '../../icons/tabler-types';
import type { IssueType } from '../IssueForm/typeFields';
import { IconChevronDown } from '../../icons/lucide';
import type { RecentIssue } from '../../lib/api';

const SORT_STORAGE_KEY = 'loupe-bead-sort-dim';
const SORT_DIR_KEY = 'loupe-bead-sort-dir';

/** Column visibility for the List rows (lo-98fe / lo-bdps) — independent of the
 *  Table's 'loupe-listview-colvis' so hiding a Table column never touches the List. */
const COLVIS_STORAGE_KEY = 'loupe-list-colvis';
/** The List's compact default: ID + TITLE on, the wider columns opt-in. */
const DEFAULT_COL_VIS: Record<SortField, boolean> = {
  id: true,
  title: true,
  status: false,
  priority: false,
  type: false,
  updated: false,
  epic: false,
};
function loadColVis(): Record<SortField, boolean> {
  const all = { ...DEFAULT_COL_VIS };
  try {
    const raw = localStorage.getItem(COLVIS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<SortField, boolean>>;
      for (const key of Object.keys(all) as SortField[])
        if (typeof parsed[key] === 'boolean') all[key] = parsed[key]!;
    }
  } catch {
    /* localStorage unavailable / bad JSON — compact defaults */
  }
  return all;
}

/** Compact date for a List row cell; full timestamp on hover. */
function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toISOString().slice(0, 10);
}

/** Priority dot colors (instrument readout, not alert) — matches the PRD ramp. */
const PRIORITY_DOT: Record<string, string> = {
  '0': 'text-priority-critical',
  '1': 'text-priority-high',
  '2': 'text-priority-medium',
  '3': 'text-priority-low',
};

/** Group-header icon for the active grouping dimension (lo-xwj0). */
function SectionIcon({ field, value }: { field: SortField; value: string }) {
  if (field === 'status') return <StatusGlyph status={value} />;
  if (field === 'priority')
    return (
      <span
        className={`text-[10px] font-mono font-bold ${PRIORITY_DOT[value] ?? 'text-loupe-muted'}`}
      >
        P{value}
      </span>
    );
  const TypeIcon = TYPE_TABLER_ICONS[value as IssueType];
  return TypeIcon ? <TypeIcon size={13} strokeWidth={1.5} /> : null;
}

interface RecentIssuesProps {
  onSelectBead?: (beadId: string, preview?: RecentIssue) => void;
  /** Bead data is owned by BeadListPanel so it can share the live status with the
   *  workspace switcher (lo-75f7). */
  issues: RecentIssue[];
  loading: boolean;
  error: string | null;
}

export function RecentIssues({ onSelectBead, issues, loading, error }: RecentIssuesProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  // Sections are expanded by default; this tracks the ones the user collapsed.
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(
    () => new Set(['closed']),
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [hiddenValues, setHiddenValues] = useState<Set<string>>(new Set());
  const [sortField, setSortField] = useState<SortField>(
    () => (localStorage.getItem(SORT_STORAGE_KEY) as SortField | null) ?? 'priority',
  );
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(() =>
    localStorage.getItem(SORT_DIR_KEY) === 'desc' ? 'desc' : 'asc',
  );
  const [colVis, setColVis] = useState<Record<SortField, boolean>>(loadColVis);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const toggleCol = useCallback((key: SortField) => {
    setColVis((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(COLVIS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* non-fatal — column visibility just won't persist */
      }
      return next;
    });
  }, []);

  // The active sort dimension's column always renders (its glyph is ▼/▲, which
  // implies "shown"); switching the sort away restores its remembered ▢/■ state.
  // Same semantic as the Table (ListView). EPIC is a grouping dim, never a column.
  const effectiveColVis = useMemo(
    () => ({ ...colVis, [sortField]: sortField !== 'epic' ? true : colVis.epic }),
    [colVis, sortField],
  );

  const handleSort = useCallback(
    (field: SortField) => {
      if (field === sortField) {
        setSortDir((d) => {
          const next = d === 'asc' ? 'desc' : 'asc';
          try {
            localStorage.setItem(SORT_DIR_KEY, next);
          } catch {
            /* non-fatal */
          }
          return next;
        });
        return;
      }
      const dir = field === 'updated' ? 'desc' : 'asc';
      setSortField(field);
      setSortDir(dir);
      setHiddenValues(new Set()); // filter values are dimension-specific
      try {
        localStorage.setItem(SORT_STORAGE_KEY, field);
        localStorage.setItem(SORT_DIR_KEY, dir);
      } catch {
        /* non-fatal */
      }
    },
    [sortField],
  );

  const toggleValue = useCallback((value: string) => {
    setHiddenValues((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  }, []);

  // Hover popout state
  const [hoveredBeadId, setHoveredBeadId] = useState<string | null>(null);
  const [popoutAnchorRect, setPopoutAnchorRect] = useState<DOMRect | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleCopyId = useCallback(async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      const el = document.createElement('textarea');
      el.value = id;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    }
  }, []);

  const toggleSection = useCallback((key: string) => {
    setCollapsedSections((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const handleBeadMouseEnter = useCallback((beadId: string, element: HTMLElement) => {
    // Clear any pending timer
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
    }
    // Delay before showing popout to avoid flicker
    hoverTimerRef.current = setTimeout(() => {
      const rect = element.getBoundingClientRect();
      setPopoutAnchorRect(rect);
      setHoveredBeadId(beadId);
    }, 250);
  }, []);

  const handleBeadMouseLeave = useCallback(() => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoveredBeadId(null);
    setPopoutAnchorRect(null);
  }, []);

  // Clean up hover timer on unmount
  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
      }
    };
  }, []);

  // Keyboard shortcut: / focuses search
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Event listener for parent pill navigation
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ id: string }>).detail;
      if (detail?.id && onSelectBead) onSelectBead(detail.id);
    };
    window.addEventListener('loupe:select-bead', handler);
    return () => window.removeEventListener('loupe:select-bead', handler);
  }, [onSelectBead]);

  /** Filter issues by search query (title, ID, or labels) */
  const searchFilteredIssues = useMemo(() => {
    if (!searchQuery.trim()) return issues;
    const q = searchQuery.toLowerCase();
    return issues.filter(
      (issue) =>
        issue.id.toLowerCase().includes(q) ||
        issue.title.toLowerCase().includes(q) ||
        issue.labels?.some((l) => l.toLowerCase().includes(q)),
    );
  }, [issues, searchQuery]);

  /** Drop rows whose active-dimension value is hidden via the FILTER row. */
  const filteredIssues = useMemo(() => {
    if (hiddenValues.size === 0) return searchFilteredIssues;
    return searchFilteredIssues.filter((i) => !hiddenValues.has(issueDimValue(i, sortField)));
  }, [searchFilteredIssues, hiddenValues, sortField]);

  const sortedIssues = useMemo(
    () => sortByDimension(filteredIssues, sortField, sortDir),
    [filteredIssues, sortField, sortDir],
  );

  const epicTree = useMemo(() => buildEpicTree(sortedIssues), [sortedIssues]);

  /** Accordion sections for STATUS/PRIORITY/TYPE; empty for flat/epic dims. */
  const sections = useMemo(
    () => (isGroupedDimension(sortField) ? groupSections(sortField, sortedIssues) : []),
    [sortField, sortedIssues],
  );

  /** Discrete values of the active dimension → the FILTER row (null = none). */
  const dimValues = useMemo(() => dimensionValues(sortField, issues), [sortField, issues]);

  // When searching, expand every section that has results.
  useEffect(() => {
    if (!searchQuery.trim()) return;
    setCollapsedSections((prev) => {
      const next = new Set(prev);
      for (const s of sections) if (s.issues.length > 0) next.delete(s.key);
      return next;
    });
  }, [searchQuery, sections]);

  /** Render a single bead row — shared between By Status and By Epic views.
   *  Which cells render is driven by the sort row's ▢/■ squares (lo-98fe / lo-bdps):
   *  a filled square shows that column in every row, like the Table. */
  const renderBeadRow = useCallback(
    (issue: RecentIssue): React.ReactNode => {
      return (
        <div
          key={issue.id}
          className="bead-row flex items-center gap-1.5 px-2 py-1 rounded hover:bg-loupe-border/30 cursor-pointer group"
          data-testid={`issue-${issue.id}`}
          onClick={() => onSelectBead?.(issue.id, issue)}
          onMouseEnter={(e) => handleBeadMouseEnter(issue.id, e.currentTarget)}
          onMouseLeave={handleBeadMouseLeave}
        >
          {effectiveColVis.id && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleCopyId(issue.id);
              }}
              className="text-[10px] font-mono text-loupe-accent hover:underline flex-shrink-0"
              title={`Click to copy ${issue.id}`}
            >
              {copiedId === issue.id ? 'Copied!' : issue.id}
            </button>
          )}
          {effectiveColVis.title ? (
            <span
              className="bead-row-title flex-1 min-w-0 text-xs font-body text-loupe-text truncate group-hover:text-loupe-accent transition-colors"
              data-testid={`bead-row-title-${issue.id}`}
            >
              {issue.title}
            </span>
          ) : (
            <span className="flex-1" aria-hidden="true" />
          )}
          {issue.parent_id && issue.parent_title && (
            <span
              className="bead-row-parent-hint ml-1 max-w-[35%] truncate text-[10px] font-body text-loupe-muted/60"
              data-testid={`parent-hint-${issue.id}`}
              title={`← ${issue.parent_title}`}
            >
              ← {issue.parent_title}
            </span>
          )}
          {effectiveColVis.status && (
            <span
              className="flex items-center justify-center w-4 shrink-0"
              data-testid={`bead-col-status-${issue.id}`}
              title={formatBeadStatus(issue.status)}
            >
              <StatusGlyph status={issue.status} />
            </span>
          )}
          {effectiveColVis.priority && (
            <span
              className={`text-[10px] font-mono font-bold shrink-0 ${PRIORITY_DOT[String(Number(issue.priority))] ?? 'text-loupe-muted'}`}
              data-testid={`bead-col-priority-${issue.id}`}
            >
              P{Number(issue.priority)}
            </span>
          )}
          {effectiveColVis.type && (
            <span
              className="flex items-center justify-center w-4 shrink-0 text-loupe-muted"
              data-testid={`bead-col-type-${issue.id}`}
              title={issue.type}
            >
              {(() => {
                const TypeIcon = TYPE_TABLER_ICONS[issue.type as IssueType];
                return TypeIcon ? (
                  <TypeIcon size={13} strokeWidth={1.5} />
                ) : (
                  <span className="text-[10px] font-mono">{issue.type?.[0] ?? '—'}</span>
                );
              })()}
            </span>
          )}
          {effectiveColVis.updated && (
            <span
              className="text-[10px] font-mono text-loupe-muted shrink-0"
              data-testid={`bead-col-updated-${issue.id}`}
              title={issue.updated_at}
            >
              {formatShortDate(issue.updated_at)}
            </span>
          )}
        </div>
      );
    },
    [
      onSelectBead,
      handleBeadMouseEnter,
      handleBeadMouseLeave,
      handleCopyId,
      copiedId,
      effectiveColVis,
    ],
  );

  if (error?.includes('No BEADS workspace')) {
    return (
      <div className="p-4" data-testid="recent-issues">
        <h2 className="text-sm font-body font-medium text-loupe-muted uppercase tracking-wider mb-3">
          Beads
        </h2>
        <div className="text-center py-4" data-testid="no-workspace">
          <span className="text-lg font-mono text-loupe-muted">--</span>
          <p className="text-xs text-loupe-muted font-body mt-1">No workspace</p>
          <p className="text-[10px] text-loupe-muted/50 font-body mt-0.5">
            No .beads/ directory found
          </p>
        </div>
      </div>
    );
  }

  if (error && !issues.length) {
    // Translate raw SQL/CLI errors into helpful messages
    let displayError = error;
    if (error.includes('bd CLI not found') || error.includes('bd CLI not available')) {
      displayError =
        'bd CLI not found — restart Loupe (npm run dev) or set BD_BIN in .env to your bd path.';
    } else if (error.includes('table not found') || error.includes('not initialized')) {
      displayError = 'Workspace needs initialization — click Setup in the sidebar header.';
    } else if (error.includes('Dolt server unreachable') || error.includes('connection refused')) {
      displayError = 'Database server not running — try restarting Loupe.';
    }
    return (
      <div className="p-4" data-testid="recent-issues">
        <h2 className="text-sm font-body font-medium text-loupe-muted uppercase tracking-wider mb-3">
          Beads
        </h2>
        <p className="text-xs text-priority-critical/80 font-body">{displayError}</p>
      </div>
    );
  }

  return (
    <div className="p-4" data-testid="recent-issues">
      {/* SORT row above the search (lo-xwj0) — replaces the sort/filter selects
          and the By Status/By Epic toggle. */}
      <SortOptionsRow
        options={SORT_DIMENSIONS.map((d) => ({
          value: d.key,
          label: d.label,
          noColumn: d.noColumn,
        }))}
        sortField={sortField}
        sortDir={sortDir}
        colVis={colVis}
        onSort={handleSort}
        onToggleCol={toggleCol}
        className="justify-center"
        testId="bead-sort"
      />
      {/* Search bar — 0.25rem margin above and below (lo-xwj0) */}
      <div className="relative mt-1 mb-1">
        <input
          ref={searchInputRef}
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search beads... (press /)"
          className="w-full px-2 py-1.5 pr-7 text-xs font-body bg-loupe-bg border border-loupe-border rounded text-loupe-text placeholder:text-loupe-muted/50 outline-none focus:border-loupe-accent"
          data-testid="bead-search-input"
        />
        {searchQuery && (
          <button
            onClick={() => setSearchQuery('')}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 text-loupe-muted hover:text-loupe-text text-xs"
            title="Clear search"
            data-testid="bead-search-clear"
          >
            ✕
          </button>
        )}
      </div>

      {/* FILTER row below the search — values of the active dimension (lo-xwj0). */}
      {dimValues && (
        <FilterValuesRow
          values={dimValues}
          hiddenValues={hiddenValues}
          onToggle={toggleValue}
          className="justify-center mb-3"
          testId="bead-filter"
        />
      )}

      {/* Search results count when filtering */}
      {searchQuery.trim() && (
        <p
          className="text-[10px] text-loupe-muted/70 font-mono mb-2"
          data-testid="search-result-count"
        >
          {filteredIssues.length} result{filteredIssues.length !== 1 ? 's' : ''} for &ldquo;
          {searchQuery}&rdquo;
        </p>
      )}

      {issues.length === 0 ? (
        loading ? (
          <p className="text-xs text-loupe-muted/50 font-body" data-testid="issues-loading">
            Loading...
          </p>
        ) : (
          <p className="text-xs text-loupe-muted font-body">No issues yet</p>
        )
      ) : filteredIssues.length === 0 && searchQuery.trim() ? (
        <p className="text-xs text-loupe-muted font-body">No beads match your search</p>
      ) : sortField === 'epic' ? (
        <div data-testid="by-epic-view">
          {epicTree.epics.map((group) => (
            <EpicGroup
              key={group.epic.id}
              data={group}
              hideClosedByDefault
              onSelectBead={onSelectBead}
              renderChild={(child) => renderBeadRow(child)}
            />
          ))}
          {epicTree.loose.length > 0 && epicTree.epics.length > 0 && (
            <div className="border-t border-loupe-border my-3" data-testid="loose-divider" />
          )}
          {epicTree.loose.map((bead) => (
            <div key={bead.id}>{renderBeadRow(bead)}</div>
          ))}
        </div>
      ) : isGroupedDimension(sortField) ? (
        <div className="flex flex-col gap-1" data-testid="bead-accordion">
          {sections.map((section) => {
            const count = section.issues.length;
            const isExpanded = !collapsedSections.has(section.key);
            if (searchQuery.trim() && count === 0) return null;
            return (
              <div key={section.key} data-testid={`bead-section-${section.key}`}>
                <button
                  className="flex items-center gap-2 w-full py-1.5 px-1 text-left hover:bg-loupe-border/20 rounded transition-colors"
                  onClick={() => toggleSection(section.key)}
                  data-testid={`bead-section-toggle-${section.key}`}
                >
                  <span className="flex items-center justify-center w-4 shrink-0 text-shell-fg">
                    <SectionIcon field={sortField} value={section.key} />
                  </span>
                  <span className="flex-1 min-w-0 truncate text-[11px] font-body font-semibold uppercase tracking-wider text-shell-fg">
                    {section.label}
                  </span>
                  <span
                    className="text-[10px] font-mono text-shell-faint tabular-nums shrink-0"
                    data-testid={`bead-section-count-${section.key}`}
                  >
                    {count}
                  </span>
                  <IconChevronDown
                    size={12}
                    className={`shrink-0 text-shell-faint transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                  />
                </button>
                {isExpanded && count > 0 && (
                  <div className="flex flex-col gap-1 pb-1 max-h-[30vh] overflow-y-auto scrollbar-subtle">
                    {section.issues.map((issue) => (
                      <div key={issue.id}>{renderBeadRow(issue)}</div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col gap-1" data-testid="bead-list-flat">
          {sortedIssues.map((issue) => (
            <div key={issue.id}>{renderBeadRow(issue)}</div>
          ))}
        </div>
      )}

      {/* Hover popout rendered via portal so it escapes sidebar overflow */}
      {hoveredBeadId &&
        popoutAnchorRect &&
        createPortal(
          <BeadPopout
            beadId={hoveredBeadId}
            anchorRect={popoutAnchorRect}
            onDismiss={handleBeadMouseLeave}
          />,
          document.body,
        )}
    </div>
  );
}
