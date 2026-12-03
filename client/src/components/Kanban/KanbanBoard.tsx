import { useState, useCallback, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  DragOverlay,
  pointerWithin,
  rectIntersection,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { useBeadsSDK } from '../../hooks/useBeadsSDK';
import { updateBead, deleteIssue } from '../../lib/api';
import type { RecentIssue } from '../../lib/api';
import { KanbanColumn } from './KanbanColumn';
import { KanbanCard } from './KanbanCard';
import { KanbanFilterBar, useKanbanFilters, applyFilters } from './KanbanFilterBar';

const COLUMNS = [
  { status: 'open', label: 'Open' },
  { status: 'in_progress', label: 'In Progress' },
  { status: 'blocked', label: 'Blocked' },
  { status: 'closed', label: 'Closed' },
] as const;

const COLUMN_IDS = new Set<string>(COLUMNS.map((c) => c.status));

/**
 * Only columns are drop targets — the column under the pointer, else the one
 * the dragged card overlaps most (lo-nfhz). With the default rectIntersection
 * over every droppable, a drop onto a column that already has cards resolved
 * to a CARD id (ignored by handleDragEnd), and a collapsed 40px column always
 * lost the overlap contest to its wide neighbours.
 */
const columnCollision: CollisionDetection = (args) => {
  const droppableContainers = args.droppableContainers.filter((c) => COLUMN_IDS.has(String(c.id)));
  const underPointer = pointerWithin({ ...args, droppableContainers });
  return underPointer.length > 0
    ? underPointer
    : rectIntersection({ ...args, droppableContainers });
};

interface KanbanBoardProps {
  onSelectBead?: (beadId: string) => void;
}

export function KanbanBoard({ onSelectBead }: KanbanBoardProps) {
  const { issues, isLive, refresh } = useBeadsSDK(100, true);
  const [dragActiveId, setDragActiveId] = useState<string | null>(null);
  const [optimisticUpdates, setOptimisticUpdates] = useState<Map<string, string>>(new Map());
  const {
    filters,
    toggleReady,
    toggleLabel,
    togglePriority,
    toggleOwner,
    toggleStatus,
    setQuery,
    removeChip,
    clearAll,
  } = useKanbanFilters();

  // Collapse state — persisted to localStorage per session
  const COLLAPSE_KEY = 'loupe-kanban-collapsed';
  const THUMBNAILS_KEY = 'loupe-kanban-show-thumbnails';
  const [showThumbnails, setShowThumbnails] = useState(() => {
    try {
      return localStorage.getItem(THUMBNAILS_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [collapsedColumns, setCollapsedColumns] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem(COLLAPSE_KEY);
      if (stored) return new Set(JSON.parse(stored) as string[]);
    } catch {
      /* ignore parse errors */
    }
    return new Set();
  });

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...collapsedColumns]));
    } catch {
      /* ignore write errors */
    }
  }, [collapsedColumns]);

  const toggleThumbnails = useCallback(() => {
    setShowThumbnails((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(THUMBNAILS_KEY, String(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const toggleCollapse = useCallback((status: string) => {
    setCollapsedColumns((prev) => {
      const next = new Set(prev);
      if (next.has(status)) {
        next.delete(status);
      } else {
        next.add(status);
      }
      return next;
    });
  }, []);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  // Parse thumbnail URLs from issue descriptions (regex on client side)
  // RecentIssue doesn't have description, so thumbnails are null unless we fetch full bead
  const thumbnails = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const issue of issues) {
      // The description field is present on the full issue object from useBeadsSDK
      const desc =
        'description' in issue
          ? String((issue as unknown as { description: string }).description || '')
          : '';
      const match = desc.match(/!\[.*?\]\(["']?([^)"'\s]+)["']?\)/);
      map.set(issue.id, match ? match[1] : null);
    }
    return map;
  }, [issues]);

  // Apply filters then group issues by status (with optimistic overrides)
  const filteredIssues = useMemo(() => applyFilters(issues, filters), [issues, filters]);

  const columnIssues = useMemo(() => {
    const groups: Record<string, RecentIssue[]> = {
      open: [],
      in_progress: [],
      blocked: [],
      closed: [],
    };
    for (const issue of filteredIssues) {
      const status = optimisticUpdates.get(issue.id) ?? issue.status;
      if (status in groups) {
        groups[status].push({ ...issue, status });
      } else {
        groups.open.push(issue);
      }
    }
    return groups;
  }, [filteredIssues, optimisticUpdates]);

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setDragActiveId(String(event.active.id));
  }, []);

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      setDragActiveId(null);
      const { active, over } = event;
      if (!over) return;

      const beadId = String(active.id);
      const targetStatus = String(over.id);

      // Find the issue's current status
      const issue = issues.find((i) => i.id === beadId);
      if (!issue) return;
      const currentStatus = optimisticUpdates.get(beadId) ?? issue.status;

      // Only update if status changed (dropped on a different column)
      if (!COLUMN_IDS.has(targetStatus) || targetStatus === currentStatus) return;

      // Optimistic update
      setOptimisticUpdates((prev) => new Map(prev).set(beadId, targetStatus));

      try {
        await updateBead(beadId, { status: targetStatus });
        refresh();
      } catch {
        // Revert optimistic update on error
        setOptimisticUpdates((prev) => {
          const next = new Map(prev);
          next.delete(beadId);
          return next;
        });
      }
    },
    [issues, optimisticUpdates, refresh],
  );

  const handleDelete = useCallback(
    async (beadId: string) => {
      try {
        await deleteIssue(beadId);
        refresh();
      } catch {
        // Silently fail — the card will reappear on next refresh
      }
    },
    [refresh],
  );

  const dragActiveIssue = dragActiveId ? issues.find((i) => i.id === dragActiveId) : null;

  return (
    <div className="h-full flex flex-col" data-testid="kanban-board">
      {/* Board controls — the panel header already labels this "Board" (lo-39ur) */}
      <div className="flex items-center gap-2 px-4 py-2 border-b border-shell-border-soft shrink-0">
        <span
          className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-shell-fg' : 'bg-shell-faint'}`}
          title={isLive ? 'Live updates active' : 'Polling every 15s'}
          data-testid="kanban-live-indicator"
        />
        <button
          type="button"
          onClick={toggleThumbnails}
          className={`ml-auto text-[10px] font-body uppercase tracking-wider px-2 py-1 rounded border transition-colors ${
            showThumbnails
              ? 'border-shell-fg text-shell-fg bg-shell-wash'
              : 'border-shell-border-soft text-shell-muted hover:text-shell-fg'
          }`}
          title="Show screenshot hero on cards when bead has an attached image"
          data-testid="kanban-toggle-thumbnails"
        >
          Thumbnails {showThumbnails ? 'on' : 'off'}
        </button>
      </div>

      {/* Filter bar */}
      <KanbanFilterBar
        issues={issues}
        filters={filters}
        onToggleReady={toggleReady}
        onToggleLabel={toggleLabel}
        onTogglePriority={togglePriority}
        onToggleOwner={toggleOwner}
        onToggleStatus={toggleStatus}
        onSetQuery={setQuery}
        onRemoveChip={removeChip}
        onClearAll={clearAll}
        testId="kanban-filter-bar"
      />

      {/* Columns */}
      <div className="flex-1 overflow-x-auto overflow-y-hidden p-4 min-h-0">
        <DndContext
          sensors={sensors}
          collisionDetection={columnCollision}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="flex gap-3.5 h-full min-h-[420px]" data-testid="kanban-columns">
            {COLUMNS.map((col) => (
              <KanbanColumn
                key={col.status}
                status={col.status}
                label={col.label}
                issues={columnIssues[col.status] || []}
                thumbnails={thumbnails}
                collapsed={collapsedColumns.has(col.status)}
                onToggleCollapse={() => toggleCollapse(col.status)}
                onEdit={(id) => onSelectBead?.(id)}
                onDelete={handleDelete}
                showThumbnails={showThumbnails}
              />
            ))}
          </div>
          {/* Portaled to <body>: the board lives in a react-grid-layout panel that
              is positioned with a CSS transform, and a position:fixed overlay inside
              a transformed ancestor is offset by that transform — the overlay (and
              the collision rect dnd-kit computes from it) landed far from the
              pointer, so no column ever registered as `over` (lo-k9no). */}
          {createPortal(
            <DragOverlay>
              {dragActiveIssue && (
                <KanbanCard
                  issue={dragActiveIssue}
                  thumbnailUrl={thumbnails.get(dragActiveIssue.id) ?? null}
                  showThumbnails={showThumbnails}
                  onEdit={() => {}}
                  onDelete={() => {}}
                  isDragOverlay
                />
              )}
            </DragOverlay>,
            document.body,
          )}
        </DndContext>
      </div>
    </div>
  );
}
