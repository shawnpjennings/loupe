import type { ViewId } from '../../lib/viewModel';

interface ViewNavProps {
  /** The lit view — null during a temporary mix (lo-41lp). */
  currentView: ViewId | null;
  onSelectView: (view: ViewId) => void;
}

/** VIEWS are saved layouts of panels (lo-41lp). The tooltip names each layout. */
const VIEWS: { id: ViewId; label: string; title: string; testId: string }[] = [
  {
    id: 'capture',
    label: 'Capture',
    title: 'Capture: List + Detail + Canvas',
    testId: 'nav-capture',
  },
  { id: 'focus', label: 'Focus', title: 'Focus: Canvas full width (F11)', testId: 'focus-toggle' },
  { id: 'table', label: 'Table', title: 'Table: Table + Detail', testId: 'nav-table' },
  { id: 'kanban', label: 'Kanban', title: 'Kanban: Kanban + Detail', testId: 'nav-kanban' },
  {
    id: 'mission',
    label: 'Mission',
    title: 'Mission: every workspace, full width (Detail opens when you pick a bead)',
    testId: 'nav-mission',
  },
];

export function ViewNav({ currentView, onSelectView }: ViewNavProps) {
  return (
    <div className="flex items-center gap-2 shrink-0" data-testid="view-nav-group">
      <span className="text-[10px] font-medium uppercase tracking-widest text-shell-muted shrink-0 hidden sm:inline">
        View
      </span>
      <div className="flex items-center gap-1 p-1 rounded-lg border border-shell-border-soft bg-shell-bg/50">
        {VIEWS.map((v) => (
          <NavTab
            key={v.id}
            active={currentView === v.id}
            onClick={() => onSelectView(v.id)}
            title={v.title}
            testId={v.testId}
            label={v.label}
          />
        ))}
      </div>
    </div>
  );
}

function NavTab({
  active,
  onClick,
  title,
  testId,
  label,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  testId: string;
  label: string;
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
      title={title}
      aria-pressed={active}
      data-testid={testId}
    >
      {label}
    </button>
  );
}
