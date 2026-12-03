import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import type { RecentIssue } from '../../lib/api';
import { BEAD_STATUSES, formatBeadStatus } from '../../lib/beadStatus';
import { StatusGlyph } from './StatusGlyph';
import { isReadyIssue, normalizePriorityLabel } from '../../lib/readyFilter';

export interface IssueFilters {
  labels: string[];
  priorities: string[];
  owners: string[];
  statuses: string[];
  readyOnly: boolean;
  query: string;
}

const EMPTY_FILTERS: IssueFilters = {
  labels: [],
  priorities: [],
  owners: [],
  statuses: [],
  readyOnly: false,
  query: '',
};
const STORAGE_KEY = 'loupe-issue-filters';
const LEGACY_STORAGE_KEY = 'loupe-kanban-filters';

const PRIORITY_OPTIONS = ['P0', 'P1', 'P2', 'P3'] as const;

const PRIORITY_COLORS: Record<string, string> = {
  P0: 'bg-priority-critical text-shell-inv',
  P1: 'bg-priority-high text-shell-inv',
  P2: 'bg-priority-medium text-shell-inv',
  P3: 'bg-priority-low text-shell-inv',
};

/** Shared toggle style for filter bar + list-panel status chips. ALL-CAPS per the
 * button capitalization standard (lo-0pfc) — covers every filter chip consistently. */
export function filterToggleButtonClass(active: boolean): string {
  return `px-2.5 py-1 rounded text-xs font-body uppercase tracking-wider border transition-colors ${
    active
      ? 'border-shell-fg bg-shell-fg text-shell-inv'
      : 'border-shell-border-soft bg-shell-bg text-shell-fg hover:border-shell-border hover:bg-shell-wash'
  }`;
}

function loadFilters(): IssueFilters {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<IssueFilters>;
      return {
        labels: Array.isArray(parsed.labels) ? parsed.labels : [],
        priorities: Array.isArray(parsed.priorities) ? parsed.priorities : [],
        owners: Array.isArray(parsed.owners) ? parsed.owners : [],
        statuses: Array.isArray(parsed.statuses) ? parsed.statuses : [],
        readyOnly: Boolean(parsed.readyOnly),
        query: typeof parsed.query === 'string' ? parsed.query : '',
      };
    }
  } catch {
    /* ignore */
  }
  return { ...EMPTY_FILTERS };
}

function saveFilters(filters: IssueFilters): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filters));
  } catch {
    /* ignore */
  }
}

/** Apply AND-combined filters to an issue list. */
export function applyIssueFilters(issues: RecentIssue[], filters: IssueFilters): RecentIssue[] {
  const { labels, priorities, owners, statuses, readyOnly, query } = filters;
  const q = query.trim().toLowerCase();
  if (
    !readyOnly &&
    !q &&
    labels.length === 0 &&
    priorities.length === 0 &&
    owners.length === 0 &&
    statuses.length === 0
  ) {
    return issues;
  }
  return issues.filter((issue) => {
    if (q) {
      const haystack = `${issue.id} ${issue.title}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    if (readyOnly && !isReadyIssue(issue)) return false;
    if (statuses.length > 0 && !statuses.includes(issue.status)) return false;
    if (labels.length > 0) {
      const issueLabels = issue.labels ?? [];
      if (!labels.some((l) => issueLabels.includes(l))) return false;
    }
    if (priorities.length > 0) {
      const issueP = normalizePriorityLabel(issue.priority);
      if (!priorities.some((p) => normalizePriorityLabel(p) === issueP)) return false;
    }
    if (owners.length > 0) {
      const owner = (issue as RecentIssue & { owner?: string }).owner ?? '';
      if (!owners.includes(owner)) return false;
    }
    return true;
  });
}

export function hasActiveFilters(filters: IssueFilters): boolean {
  return (
    filters.readyOnly ||
    filters.query.trim().length > 0 ||
    filters.labels.length > 0 ||
    filters.priorities.length > 0 ||
    filters.owners.length > 0 ||
    filters.statuses.length > 0
  );
}

export function useIssueFilters() {
  const [filters, setFilters] = useState<IssueFilters>(loadFilters);

  useEffect(() => {
    saveFilters(filters);
  }, [filters]);

  const toggleReady = useCallback(() => {
    setFilters((prev) => ({ ...prev, readyOnly: !prev.readyOnly }));
  }, []);

  const toggleLabel = useCallback((label: string) => {
    setFilters((prev) => ({
      ...prev,
      labels: prev.labels.includes(label)
        ? prev.labels.filter((l) => l !== label)
        : [...prev.labels, label],
    }));
  }, []);

  const togglePriority = useCallback((priority: string) => {
    setFilters((prev) => ({
      ...prev,
      priorities: prev.priorities.includes(priority)
        ? prev.priorities.filter((p) => p !== priority)
        : [...prev.priorities, priority],
    }));
  }, []);

  const toggleOwner = useCallback((owner: string) => {
    setFilters((prev) => ({
      ...prev,
      owners: prev.owners.includes(owner)
        ? prev.owners.filter((o) => o !== owner)
        : [...prev.owners, owner],
    }));
  }, []);

  const toggleStatus = useCallback((status: string) => {
    setFilters((prev) => ({
      ...prev,
      statuses: prev.statuses.includes(status)
        ? prev.statuses.filter((s) => s !== status)
        : [...prev.statuses, status],
    }));
  }, []);

  const setQuery = useCallback((query: string) => {
    setFilters((prev) => ({ ...prev, query }));
  }, []);

  const removeChip = useCallback((type: keyof IssueFilters, value: string) => {
    if (type === 'readyOnly') {
      setFilters((prev) => ({ ...prev, readyOnly: false }));
      return;
    }
    setFilters((prev) => ({
      ...prev,
      [type]: (prev[type] as string[]).filter((v) => v !== value),
    }));
  }, []);

  const clearAll = useCallback(() => {
    setFilters({ ...EMPTY_FILTERS });
  }, []);

  return {
    filters,
    toggleReady,
    toggleLabel,
    togglePriority,
    toggleOwner,
    toggleStatus,
    setQuery,
    removeChip,
    clearAll,
  };
}

interface DropdownProps {
  label: string;
  options: string[];
  selected: string[];
  onToggle: (value: string) => void;
  renderOption?: (value: string, isSelected: boolean) => React.ReactNode;
}

function FilterDropdown({ label, options, selected, onToggle, renderOption }: DropdownProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const count = selected.length;

  return (
    <div ref={ref} className="relative" data-testid={`filter-dropdown-${label.toLowerCase()}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-1.5 ${filterToggleButtonClass(count > 0)}`}
      >
        {label}
        {count > 0 && (
          <span className="bg-shell-fg text-shell-inv text-[10px] font-mono rounded-full w-4 h-4 flex items-center justify-center">
            {count}
          </span>
        )}
        <svg
          className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && options.length > 0 && (
        <div className="absolute top-full left-0 mt-1 z-50 min-w-[160px] max-h-[240px] overflow-y-auto rounded border border-shell-border bg-shell-bg shadow-lg">
          {options.map((opt) => {
            const isSelected = selected.includes(opt);
            return (
              <button
                key={opt}
                type="button"
                onClick={() => onToggle(opt)}
                className={`
                  w-full flex items-center gap-2 px-3 py-1.5 text-xs font-body text-left
                  transition-colors hover:bg-shell-wash
                  ${isSelected ? 'text-shell-fg' : 'text-shell-muted'}
                `}
              >
                <span
                  className={`w-3.5 h-3.5 rounded border flex items-center justify-center flex-shrink-0 ${
                    isSelected ? 'border-shell-fg bg-shell-fg' : 'border-shell-border-soft'
                  }`}
                >
                  {isSelected && (
                    <svg
                      className="w-2.5 h-2.5 text-shell-inv"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={3}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </span>
                {renderOption ? (
                  renderOption(opt, isSelected)
                ) : (
                  <span className="truncate">{opt || '(none)'}</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {open && options.length === 0 && (
        <div className="absolute top-full left-0 mt-1 z-50 min-w-[120px] rounded border border-shell-border bg-shell-bg shadow-lg px-3 py-2">
          <span className="text-[11px] text-shell-muted italic">No options</span>
        </div>
      )}
    </div>
  );
}

interface IssueFilterBarProps {
  issues: RecentIssue[];
  filters: IssueFilters;
  onToggleReady: () => void;
  onToggleLabel: (label: string) => void;
  onTogglePriority: (priority: string) => void;
  onToggleOwner: (owner: string) => void;
  onToggleStatus: (status: string) => void;
  onSetQuery: (query: string) => void;
  onRemoveChip: (type: keyof IssueFilters, value: string) => void;
  onClearAll: () => void;
  testId?: string;
}

export function IssueFilterBar({
  issues,
  filters,
  onToggleReady,
  onToggleLabel,
  onTogglePriority,
  onToggleOwner,
  onToggleStatus,
  onSetQuery,
  onRemoveChip,
  onClearAll,
  testId = 'issue-filter-bar',
}: IssueFilterBarProps) {
  const uniqueLabels = useMemo(() => {
    const set = new Set<string>();
    for (const issue of issues) {
      for (const label of issue.labels ?? []) {
        set.add(label);
      }
    }
    return [...set].sort();
  }, [issues]);

  const uniqueOwners = useMemo(() => {
    const set = new Set<string>();
    for (const issue of issues) {
      const owner = (issue as RecentIssue & { owner?: string }).owner;
      if (owner) set.add(owner);
    }
    return [...set].sort();
  }, [issues]);

  const active = hasActiveFilters(filters);

  return (
    <div
      className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-shell-border-soft shrink-0"
      data-testid={testId}
    >
      <span className="text-shell-muted text-xs mr-1" title="Filter issues">
        <svg
          className="w-3.5 h-3.5 inline-block"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z"
          />
        </svg>
      </span>

      <input
        type="text"
        value={filters.query}
        onChange={(e) => onSetQuery(e.target.value)}
        placeholder="Search id or title…"
        className="w-44 px-2 py-1 rounded text-xs font-body bg-shell-bg border border-shell-border-soft text-shell-fg placeholder:text-shell-faint outline-none focus:border-loupe-accent"
        data-testid="filter-search"
        aria-label="Search beads"
      />

      {BEAD_STATUSES.map((status) => {
        const active = filters.statuses.includes(status);
        return (
          <button
            key={status}
            type="button"
            onClick={() => onToggleStatus(status)}
            className={`inline-flex items-center gap-1.5 ${filterToggleButtonClass(active)}`}
            data-testid={`filter-status-${status}`}
            aria-pressed={active}
          >
            <StatusGlyph status={status} className="text-inherit" />
            {formatBeadStatus(status)}
          </button>
        );
      })}

      <button
        type="button"
        onClick={onToggleReady}
        className={filterToggleButtonClass(filters.readyOnly)}
        title="Filter to open, unblocked work (approximates bd ready — not a bead status)"
        data-testid="filter-ready"
      >
        Ready work
      </button>

      <FilterDropdown
        label="Label"
        options={uniqueLabels}
        selected={filters.labels}
        onToggle={onToggleLabel}
      />
      <FilterDropdown
        label="Priority"
        options={[...PRIORITY_OPTIONS]}
        selected={filters.priorities}
        onToggle={onTogglePriority}
        renderOption={(opt) => (
          <span
            className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${PRIORITY_COLORS[opt] ?? ''}`}
          >
            {opt}
          </span>
        )}
      />
      <FilterDropdown
        label="Owner"
        options={uniqueOwners}
        selected={filters.owners}
        onToggle={onToggleOwner}
      />

      {active && (
        <>
          <span className="w-px h-4 bg-shell-border-soft mx-1" />
          {filters.readyOnly && (
            <Chip type="readyOnly" value="Ready work" onRemove={onRemoveChip} />
          )}
          {filters.statuses.map((status) => (
            <Chip
              key={`status-${status}`}
              type="statuses"
              value={status}
              onRemove={onRemoveChip}
              displayValue={formatBeadStatus(status)}
            />
          ))}
          {filters.labels.map((label) => (
            <Chip key={`label-${label}`} type="labels" value={label} onRemove={onRemoveChip} />
          ))}
          {filters.priorities.map((p) => (
            <Chip
              key={`priority-${p}`}
              type="priorities"
              value={p}
              onRemove={onRemoveChip}
              colorClass={PRIORITY_COLORS[p]}
            />
          ))}
          {filters.owners.map((o) => (
            <Chip key={`owner-${o}`} type="owners" value={o} onRemove={onRemoveChip} />
          ))}
          <button
            type="button"
            onClick={onClearAll}
            className="text-[11px] font-body text-shell-muted hover:text-priority-critical transition-colors ml-1 uppercase tracking-wider"
            data-testid="filter-clear-all"
          >
            Clear all
          </button>
        </>
      )}
    </div>
  );
}

interface ChipProps {
  type: keyof IssueFilters;
  value: string;
  onRemove: (type: keyof IssueFilters, value: string) => void;
  colorClass?: string;
  displayValue?: string;
}

function Chip({ type, value, onRemove, colorClass, displayValue }: ChipProps) {
  return (
    <span
      className={`
        inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono
        ${colorClass ?? 'bg-shell-border-soft text-shell-fg'}
      `}
      data-testid={`filter-chip-${type}-${value}`}
    >
      {displayValue ?? value}
      <button
        type="button"
        onClick={() => onRemove(type, value)}
        className="hover:text-priority-critical transition-colors leading-none"
        title={`Remove ${value} filter`}
      >
        <svg
          className="w-3 h-3"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </span>
  );
}
