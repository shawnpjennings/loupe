import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { TYPE_TABLER_ICONS, type TypeIconComponent } from '../../icons/tabler-types';
import { formLabelClass } from '../../lib/formStyles';
import type { IssueType } from './typeFields';
import { ISSUE_TYPES } from './typeFields';

export const ISSUE_TYPE_ICONS: Record<IssueType, TypeIconComponent> = TYPE_TABLER_ICONS;

const TYPE_TITLE: Record<IssueType, string> = {
  bug: 'Bug',
  task: 'Task',
  feature: 'Feature',
  epic: 'Epic',
  chore: 'Chore',
  decision: 'Decision',
};

/** Hover descriptions for the type buttons (lo-n1dx). */
export const TYPE_DESC: Record<IssueType, string> = {
  bug: 'Something is broken or behaves wrong — has steps to reproduce, actual and expected behavior.',
  task: 'A concrete unit of work to get done, with an optional checklist.',
  feature: 'New functionality or an enhancement to build.',
  epic: 'A parent bead that groups child beads into a larger goal.',
  chore: 'Maintenance work — cleanup, dependencies, tooling. No user-facing change.',
  decision: 'A decision to record — context, options considered, and the outcome.',
};

interface TypeIconGridProps {
  /** null = nothing selected (the bead editor while a bead loads, lo-beb0). */
  value: IssueType | null;
  onChange: (type: IssueType) => void;
  testIdPrefix?: string;
  /** Heading shown above the grid, e.g. "Type" → renders "TYPE: TASK". */
  label?: string;
}

const TYPE_ICON_SIZE = 24;
const TYPE_ICON_STROKE = 1;

/** Portaled so it escapes the sidebar's overflow clipping; fixed overlays sit at z-1000+. */
function TypeTooltip({ type, anchorRect }: { type: IssueType; anchorRect: DOMRect }) {
  const width = 240;
  const left = Math.max(
    8,
    Math.min(anchorRect.left + anchorRect.width / 2 - width / 2, window.innerWidth - width - 8),
  );
  return createPortal(
    <div
      role="tooltip"
      className="fixed z-[1000] px-2.5 py-1.5 rounded-md border border-shell-border bg-shell-bg shadow-lg pointer-events-none"
      style={{ left, top: anchorRect.bottom + 6, width }}
      data-testid={`type-tooltip-${type}`}
    >
      <span className="block text-[10px] font-body font-semibold uppercase tracking-wider text-loupe-accent">
        {TYPE_TITLE[type]}
      </span>
      <span className="block text-[11px] font-body text-shell-fg leading-snug">
        {TYPE_DESC[type]}
      </span>
    </div>,
    document.body,
  );
}

export function TypeIconGrid({
  value,
  onChange,
  testIdPrefix = 'type-',
  label = 'Type',
}: TypeIconGridProps) {
  const [hovered, setHovered] = useState<{ type: IssueType; rect: DOMRect } | null>(null);

  const showTooltip = useCallback((type: IssueType, el: HTMLElement) => {
    setHovered({ type, rect: el.getBoundingClientRect() });
  }, []);
  const hideTooltip = useCallback(() => setHovered(null), []);

  return (
    <>
      <span className={formLabelClass} data-testid={`${testIdPrefix}selected-label`}>
        {label}:{' '}
        <span className="text-loupe-accent font-semibold">{value ? TYPE_TITLE[value] : '…'}</span>
      </span>
      <div className="grid grid-cols-6 gap-1" data-testid="issue-type-group">
        {ISSUE_TYPES.map((t) => {
          const active = value === t;
          const Icon = ISSUE_TYPE_ICONS[t];
          return (
            <button
              key={t}
              type="button"
              onClick={() => onChange(t)}
              className={`p-2 flex items-center justify-center rounded-md border transition-colors ${
                active
                  ? 'border-shell-fg bg-shell-fg text-shell-inv'
                  : 'border-shell-border bg-transparent text-shell-fg hover:border-shell-border hover:bg-shell-wash'
              }`}
              data-testid={`${testIdPrefix}${t}`}
              aria-pressed={active}
              aria-label={TYPE_TITLE[t]}
              onMouseEnter={(e) => showTooltip(t, e.currentTarget)}
              onMouseLeave={hideTooltip}
              onFocus={(e) => showTooltip(t, e.currentTarget)}
              onBlur={hideTooltip}
            >
              <Icon size={TYPE_ICON_SIZE} strokeWidth={TYPE_ICON_STROKE} />
            </button>
          );
        })}
      </div>
      {hovered && <TypeTooltip type={hovered.type} anchorRect={hovered.rect} />}
    </>
  );
}
