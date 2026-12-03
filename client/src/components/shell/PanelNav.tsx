import { IconLayoutColumns } from '../../icons/lucide';
import type { PanelId } from '../../hooks/usePanelLayout';

/**
 * One toggle per panel (lo-41lp). The row always shows exactly what's on
 * screen; toggling makes a temporary mix (no VIEW lit) until a view is picked.
 * Kanban keeps its old testid (panel-toggle-board) so existing links/specs hold.
 */
const PANELS: { id: PanelId; label: string; testId: string }[] = [
  { id: 'beadList', label: 'List', testId: 'panel-toggle-beadList' },
  { id: 'beadDetail', label: 'Detail', testId: 'panel-toggle-beadDetail' },
  { id: 'canvas', label: 'Canvas', testId: 'panel-toggle-canvas' },
  { id: 'table', label: 'Table', testId: 'panel-toggle-table' },
  { id: 'kanban', label: 'Kanban', testId: 'panel-toggle-board' },
  { id: 'mission', label: 'Mission', testId: 'panel-toggle-mission' },
];

interface PanelNavProps {
  visible: Record<PanelId, boolean>;
  onTogglePanel: (id: PanelId) => void;
  /** "Reset this view": the lit (or last lit) view's default layout. */
  onResetView: () => void;
}

export function PanelNav({ visible, onTogglePanel, onResetView }: PanelNavProps) {
  return (
    <div className="flex items-center gap-2 shrink-0" data-testid="panel-nav-group">
      {/* Hidden below 2xl (with tighter tab padding) so the header fits one row at 1280px (lo-2yj6, lo-41lp). */}
      <span className="text-[10px] font-medium uppercase tracking-widest text-shell-muted shrink-0 hidden 2xl:inline">
        Panels
      </span>
      <div className="flex items-center gap-1 p-1 rounded-lg border border-shell-border-soft bg-shell-bg/50">
        {PANELS.map((p) => (
          <PanelTab
            key={p.id}
            label={p.label}
            active={visible[p.id]}
            onClick={() => onTogglePanel(p.id)}
            testId={p.testId}
          />
        ))}
      </div>
      <button
        type="button"
        onClick={onResetView}
        title="Reset this view to its default layout"
        className="w-7 h-7 flex items-center justify-center rounded text-shell-muted hover:text-shell-fg hover:bg-shell-wash transition-colors shrink-0"
        data-testid="reset-layout-btn"
        aria-label="Reset this view to its default layout"
      >
        <IconLayoutColumns size={16} strokeWidth={2} />
      </button>
    </div>
  );
}

function PanelTab({
  label,
  active,
  onClick,
  testId,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-7 px-1.5 2xl:px-2.5 rounded-md text-[11px] font-body font-semibold uppercase tracking-wider transition-colors ${
        active
          ? 'bg-shell-fg text-shell-inv'
          : 'text-shell-muted hover:text-shell-fg hover:bg-shell-wash'
      }`}
      title={active ? `Hide ${label}` : `Show ${label}`}
      aria-pressed={active}
      data-testid={testId}
    >
      {label}
    </button>
  );
}
