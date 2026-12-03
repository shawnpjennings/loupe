import { useState, useCallback, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { RecentIssue, BeadDetail } from '../../lib/api';
import { getBead } from '../../lib/api';

/** Module-level cache so repeated hovers don't re-fetch */
const beadCache = new Map<string, BeadDetail>();

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

/** Compact relative age for a card corner (e.g. 2h, 3d). */
function relativeAge(iso?: string): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}

/** Priority → token dot class (P4 = faint outline). */
const CARD_PRIORITY_DOT: Record<string, string> = {
  '0': 'bg-priority-critical',
  '1': 'bg-priority-high',
  '2': 'bg-priority-medium',
  '3': 'bg-priority-low',
};

interface BeadHoverPopoverProps {
  beadId: string;
  issueTitle: string;
  visible: boolean;
  anchorRect: DOMRect | null;
}

function BeadHoverPopover({ beadId, issueTitle, visible, anchorRect }: BeadHoverPopoverProps) {
  const [detail, setDetail] = useState<BeadDetail | null>(beadCache.get(beadId) ?? null);
  const [loading, setLoading] = useState(!beadCache.has(beadId));

  useEffect(() => {
    if (!visible) return;
    if (beadCache.has(beadId)) {
      setDetail(beadCache.get(beadId)!);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getBead(beadId)
      .then((d) => {
        beadCache.set(beadId, d);
        if (!cancelled) {
          setDetail(d);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [beadId, visible]);

  if (!visible || !anchorRect) return null;

  const popoverWidth = 320;
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const spaceRight = viewportWidth - anchorRect.right;
  const positionRight = spaceRight > popoverWidth + 16;

  const style: React.CSSProperties = positionRight
    ? {
        position: 'fixed',
        top: anchorRect.top,
        left: anchorRect.right + 8,
        maxWidth: popoverWidth,
        zIndex: 50,
      }
    : {
        position: 'fixed',
        top: anchorRect.bottom + 8,
        left: anchorRect.left,
        maxWidth: popoverWidth,
        zIndex: 50,
      };

  const descriptionText = detail?.description
    ? detail.description.slice(0, 300) + (detail.description.length > 300 ? '...' : '')
    : null;

  const title = detail?.title ?? issueTitle;

  return (
    <div
      style={style}
      className="bg-shell-bg border border-shell-border rounded-[10px] shadow-lg p-3 pointer-events-none"
      data-testid={`kanban-hover-popover-${beadId}`}
    >
      <code className="text-[10px] font-mono text-shell-faint block mb-2">{beadId}</code>
      {loading ? (
        <p className="text-shell-muted text-xs font-body">Loading...</p>
      ) : detail ? (
        <div className="space-y-2">
          <p className="text-sm font-body text-shell-fg font-medium leading-snug">{title}</p>
          {descriptionText ? (
            <p className="text-xs font-body text-shell-muted leading-relaxed whitespace-pre-wrap">
              {descriptionText}
            </p>
          ) : (
            <p className="text-xs font-body text-shell-faint italic">No description</p>
          )}
          <div className="flex flex-wrap gap-1">
            {(detail.labels ?? []).map((label) => (
              <span
                key={label}
                className="text-[9px] font-mono px-1 py-0.5 rounded border border-shell-border-soft text-shell-muted"
              >
                {label}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-3 text-[10px] text-shell-muted font-body">
            <span>
              Priority: <strong className="text-shell-fg">P{detail.priority}</strong>
            </span>
            {detail.owner && (
              <span>
                Owner: <strong className="text-shell-fg">{detail.owner}</strong>
              </span>
            )}
            {detail.created_at && <span>{formatDate(detail.created_at)}</span>}
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm font-body text-shell-fg font-medium leading-snug">{title}</p>
          <p className="text-shell-muted text-xs font-body">Failed to load details</p>
        </div>
      )}
    </div>
  );
}

interface CardContentProps {
  issue: RecentIssue;
  thumbnailUrl: string | null;
  showThumbnails: boolean;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
}

/** Static card content — used both in sortable wrapper and drag overlay */
function CardContent({ issue, thumbnailUrl, showThumbnails, onEdit, onDelete }: CardContentProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleDeleteClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (confirmDelete) {
        onDelete(issue.id);
        setConfirmDelete(false);
      } else {
        setConfirmDelete(true);
      }
    },
    [confirmDelete, issue.id, onDelete],
  );

  const handleCancelDelete = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmDelete(false);
  }, []);

  return (
    <>
      {/* Optional screenshot hero — toggle via board header */}
      {showThumbnails &&
        (thumbnailUrl ? (
          <img
            src={`/api/images/${thumbnailUrl.split('/').pop()}`}
            alt=""
            className="w-full h-16 object-cover bg-shell-void border-b border-shell-border-soft"
            data-testid="card-thumbnail"
          />
        ) : (
          <div
            className="w-full h-16 bg-shell-void border-b border-shell-border-soft flex items-center justify-center"
            data-testid="card-placeholder"
          >
            <span className="text-shell-faint text-sm font-mono">▣</span>
          </div>
        ))}

      {/* Body */}
      <div className="p-2.5">
        <div className="flex items-center gap-2 mb-1.5">
          <span
            className={`inline-block w-2 h-2 rounded-full shrink-0 ${
              CARD_PRIORITY_DOT[issue.priority] ?? 'border border-shell-faint'
            }`}
            title={`P${issue.priority}`}
            data-testid={`kanban-priority-dot-${issue.id}`}
          />
          <span className="text-[9px] font-mono text-shell-muted">{issue.id}</span>
          {issue.updated_at && (
            <span className="text-[9px] font-mono uppercase tracking-wider text-shell-faint ml-auto">
              {relativeAge(issue.updated_at)}
            </span>
          )}
        </div>
        <p className="text-[11px] font-body text-shell-fg leading-snug line-clamp-2">
          {issue.title}
        </p>
        {(issue.labels ?? []).length > 0 && (
          <div className="flex items-center gap-1 flex-wrap mt-2">
            {(issue.labels ?? []).slice(0, 2).map((label) => (
              <span
                key={label}
                className="text-[9px] font-mono px-2 py-0.5 rounded-full border border-shell-border-soft text-shell-muted uppercase tracking-wider"
              >
                {label}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Footer actions — visible on hover */}
      <div className="flex items-center justify-end px-2 py-1 border-t border-shell-border-soft">
        <div className="flex gap-1 items-center">
          {confirmDelete ? (
            <span
              className="flex items-center gap-1"
              data-testid={`kanban-delete-confirm-${issue.id}`}
            >
              <button
                onClick={handleDeleteClick}
                className="text-priority-critical hover:text-priority-critical text-[10px] font-body font-medium"
                title="Confirm delete"
              >
                Delete?
              </button>
              <button
                onClick={handleCancelDelete}
                className="text-shell-muted hover:text-shell-fg text-[10px] font-body"
                title="Cancel"
              >
                Cancel
              </button>
            </span>
          ) : (
            <span className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(issue.id);
                }}
                className="text-shell-faint hover:text-shell-fg text-xs"
                title="Edit"
                data-testid={`kanban-edit-${issue.id}`}
              >
                ✎
              </button>
              <button
                onClick={handleDeleteClick}
                className="text-shell-faint hover:text-priority-critical text-xs"
                title="Delete"
                data-testid={`kanban-delete-${issue.id}`}
              >
                ✕
              </button>
            </span>
          )}
        </div>
      </div>
    </>
  );
}

interface KanbanCardProps extends CardContentProps {
  isDragOverlay?: boolean;
  showThumbnails: boolean;
}

const cardBaseClass =
  'w-full bg-shell-bg border border-shell-border-soft rounded-[10px] overflow-hidden cursor-grab active:cursor-grabbing group transition-colors hover:bg-shell-wash hover:border-shell-border';

/** Sortable card wrapper — uses useSortable hook for dnd-kit integration */
export function KanbanCard({
  issue,
  thumbnailUrl,
  showThumbnails,
  onEdit,
  onDelete,
  isDragOverlay,
}: KanbanCardProps) {
  if (isDragOverlay) {
    return (
      <div
        className={`${cardBaseClass} shadow-lg border-shell-border w-[240px]`}
        data-testid={`kanban-card-${issue.id}`}
      >
        <CardContent
          issue={issue}
          thumbnailUrl={thumbnailUrl}
          showThumbnails={showThumbnails}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      </div>
    );
  }

  return (
    <SortableCard
      issue={issue}
      thumbnailUrl={thumbnailUrl}
      showThumbnails={showThumbnails}
      onEdit={onEdit}
      onDelete={onDelete}
    />
  );
}

function SortableCard({ issue, thumbnailUrl, showThumbnails, onEdit, onDelete }: CardContentProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: issue.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const [hoverVisible, setHoverVisible] = useState(false);
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const handleMouseEnter = useCallback(() => {
    if (isDragging) return;
    hoverTimer.current = setTimeout(() => {
      if (cardRef.current) {
        setAnchorRect(cardRef.current.getBoundingClientRect());
      }
      setHoverVisible(true);
    }, 500);
  }, [isDragging]);

  const handleMouseLeave = useCallback(() => {
    if (hoverTimer.current) {
      clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
    setHoverVisible(false);
  }, []);

  useEffect(() => {
    if (isDragging) {
      setHoverVisible(false);
      if (hoverTimer.current) {
        clearTimeout(hoverTimer.current);
        hoverTimer.current = null;
      }
    }
  }, [isDragging]);

  useEffect(() => {
    return () => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
    };
  }, []);

  return (
    <>
      <div
        ref={(node) => {
          setNodeRef(node);
          cardRef.current = node;
        }}
        style={style}
        {...attributes}
        {...listeners}
        className={cardBaseClass}
        data-testid={`kanban-card-${issue.id}`}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          onEdit(issue.id);
        }}
      >
        <CardContent
          issue={issue}
          thumbnailUrl={thumbnailUrl}
          showThumbnails={showThumbnails}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      </div>
      {/* Portaled: the board's grid panel is CSS-transformed, which would offset this
          position:fixed popover (computed from viewport coords) by the panel's
          translate — it rendered hundreds of px away, often off-screen (lo-f9v8). */}
      {createPortal(
        <BeadHoverPopover
          beadId={issue.id}
          issueTitle={issue.title}
          visible={hoverVisible}
          anchorRect={anchorRect}
        />,
        document.body,
      )}
    </>
  );
}
