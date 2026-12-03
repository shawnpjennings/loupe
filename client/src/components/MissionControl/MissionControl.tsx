import { useEffect, useMemo, useState, useCallback } from 'react';
import { fetchMissionControl, type MissionWorkspace, type RecentIssue } from '../../lib/api';

interface MissionControlProps {
  /** Open a bead in the editor. Mirrors KanbanBoard's onSelectBead. */
  onSelectBead?: (beadId: string) => void;
}

/** Status rows in display order, with glyph + label (beads glyph language). */
const STATUS_ORDER: { key: string; label: string; glyph: string }[] = [
  { key: 'open', label: 'Open', glyph: '○' },
  { key: 'in_progress', label: 'In Progress', glyph: '◐' },
  { key: 'blocked', label: 'Blocked', glyph: '●' },
  { key: 'deferred', label: 'Deferred', glyph: '❄' },
  { key: 'closed', label: 'Closed', glyph: '✓' },
];

/** Sections expanded by default — active work, not the (often huge) closed pile. */
const DEFAULT_EXPANDED = new Set(['open', 'in_progress', 'blocked']);

function groupByStatus(beads: RecentIssue[]): Record<string, RecentIssue[]> {
  const groups: Record<string, RecentIssue[]> = {};
  for (const b of beads) {
    (groups[b.status] ??= []).push(b);
  }
  return groups;
}

export function MissionControl({ onSelectBead }: MissionControlProps) {
  const [workspaces, setWorkspaces] = useState<MissionWorkspace[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    fetchMissionControl()
      .then((res) => setWorkspaces(res.workspaces))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load'));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <div
        className="h-full flex flex-col items-center justify-center gap-3 p-6 text-center"
        data-testid="mission-control-error"
      >
        <p className="text-sm text-shell-muted font-body">Couldn’t load Mission Control.</p>
        <p className="text-xs text-shell-faint font-mono max-w-md">{error}</p>
        <button
          onClick={load}
          className="px-3 py-1.5 text-xs font-body uppercase tracking-wider rounded border border-shell-border text-shell-fg hover:border-loupe-accent transition-colors"
          data-testid="mission-retry"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!workspaces) {
    return (
      <div
        className="h-full flex items-center justify-center p-6"
        data-testid="mission-control-loading"
      >
        <p className="text-sm text-shell-muted font-body">Loading workspaces…</p>
      </div>
    );
  }

  return (
    <div className="h-full overflow-x-auto overflow-y-hidden" data-testid="mission-control">
      <div className="h-full flex gap-3 p-3 min-w-min">
        {workspaces.map((ws) => (
          <WorkspaceColumn key={ws.path} workspace={ws} onSelectBead={onSelectBead} />
        ))}
        {workspaces.length === 0 && (
          <div className="h-full flex items-center justify-center px-6">
            <p className="text-sm text-shell-muted font-body">No registered workspaces.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function WorkspaceColumn({
  workspace,
  onSelectBead,
}: {
  workspace: MissionWorkspace;
  onSelectBead?: (beadId: string) => void;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(DEFAULT_EXPANDED);
  const groups = useMemo(() => groupByStatus(workspace.beads), [workspace.beads]);

  const toggle = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const total = workspace.beads.length;

  return (
    <div
      className="w-72 shrink-0 h-full flex flex-col rounded-[10px] border border-shell-border-soft bg-shell-bg/40 overflow-hidden"
      data-testid={`mission-column-${workspace.name}`}
    >
      {/* Column header */}
      <div className="shrink-0 px-3 py-2.5 border-b border-shell-border-soft flex items-center gap-2">
        {workspace.active && (
          <span
            className="w-1.5 h-1.5 rounded-full bg-loupe-accent shrink-0"
            title="Active workspace"
            data-testid={`mission-active-dot-${workspace.name}`}
          />
        )}
        <span className="text-[12px] font-sans font-semibold uppercase tracking-wider text-shell-fg truncate">
          {workspace.name}
        </span>
        <span className="ml-auto text-[10px] font-mono text-shell-faint shrink-0">{total}</span>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto scrollbar-hidden">
        {workspace.error ? (
          <div className="p-3 text-center" data-testid={`mission-column-error-${workspace.name}`}>
            <p className="text-xs text-priority-critical font-body">Failed to load</p>
            <p className="text-[10px] text-shell-faint font-mono mt-1 break-words">
              {workspace.error}
            </p>
          </div>
        ) : total === 0 ? (
          <p className="p-3 text-xs text-shell-faint font-body italic">No beads</p>
        ) : (
          STATUS_ORDER.map(({ key, label, glyph }) => {
            const beads = groups[key] ?? [];
            if (beads.length === 0) return null;
            const isOpen = expanded.has(key);
            return (
              <div key={key} className="border-b border-shell-border-soft/50 last:border-b-0">
                <button
                  onClick={() => toggle(key)}
                  className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-shell-wash transition-colors"
                  data-testid={`mission-status-${workspace.name}-${key}`}
                  aria-expanded={isOpen}
                >
                  <span className="text-shell-muted text-[11px] w-3 shrink-0">{glyph}</span>
                  <span className="text-[11px] font-body uppercase tracking-wider text-shell-muted">
                    {label}
                  </span>
                  <span className="ml-auto text-[10px] font-mono text-shell-faint">
                    {beads.length}
                  </span>
                  <span className="text-shell-faint text-[9px] w-2 shrink-0">
                    {isOpen ? '▾' : '▸'}
                  </span>
                </button>
                {isOpen && (
                  <ul className="pb-1">
                    {beads.map((b) => (
                      <li key={b.id}>
                        <button
                          onClick={() => onSelectBead?.(b.id)}
                          className="w-full text-left px-3 py-1 hover:bg-shell-wash transition-colors group"
                          data-testid={`mission-bead-${b.id}`}
                          title={b.title}
                        >
                          <span className="text-[9px] font-mono text-shell-faint group-hover:text-loupe-accent block">
                            {b.id}
                          </span>
                          <span className="text-[11px] font-body text-shell-fg leading-snug line-clamp-2">
                            {b.title}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
