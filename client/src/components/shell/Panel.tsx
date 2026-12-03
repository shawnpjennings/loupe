import type { ReactNode } from 'react';

interface PanelProps {
  title: string;
  children: ReactNode;
  testId?: string;
  className?: string;
  hidden?: boolean;
  /** Controls on the right of the title bar (buttons there never start a drag). */
  actions?: ReactNode;
}

export function Panel({ title, children, testId, className = '', hidden, actions }: PanelProps) {
  if (hidden) return null;

  return (
    <div
      className={`shell-panel float-card h-full flex flex-col min-h-0 overflow-hidden ${className}`}
      data-testid={testId}
    >
      <div
        className="panel-drag-handle drag-handle flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-3 py-2 border-b border-shell-border-soft shrink-0 cursor-grab active:cursor-grabbing select-none"
        title="Drag to move panel"
      >
        <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-shell-fg pointer-events-none shrink-0">
          {title}
        </span>
        {actions && (
          <div className="flex items-center justify-end flex-wrap gap-1.5 ml-auto -my-1">
            {actions}
          </div>
        )}
      </div>
      <div className="shell-panel-body flex-1 min-h-0 overflow-hidden flex flex-col">
        {children}
      </div>
    </div>
  );
}
