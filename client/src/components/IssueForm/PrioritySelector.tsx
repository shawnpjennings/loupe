import { priorityChipUnselectedClass } from '../../lib/formStyles';

const PRIORITIES = [
  {
    value: 0,
    label: 'P0',
    description: 'Critical — blocks release',
    selected: 'bg-priority-critical/15 text-priority-critical border-priority-critical font-medium',
    unselected: `${priorityChipUnselectedClass} hover:text-priority-critical hover:border-priority-critical`,
  },
  {
    value: 1,
    label: 'P1',
    description: 'High — fix this sprint',
    selected: 'bg-priority-high/15 text-priority-high border-priority-high font-medium',
    unselected: `${priorityChipUnselectedClass} hover:text-priority-high hover:border-priority-high`,
  },
  {
    value: 2,
    label: 'P2',
    description: 'Medium — next sprint',
    selected: 'bg-priority-medium/15 text-priority-medium border-priority-medium font-medium',
    unselected: `${priorityChipUnselectedClass} hover:text-priority-medium hover:border-priority-medium`,
  },
  {
    value: 3,
    label: 'P3',
    description: 'Low — nice to have',
    selected: 'bg-priority-low/15 text-priority-low border-priority-low font-medium',
    unselected: `${priorityChipUnselectedClass} hover:text-priority-low hover:border-priority-low`,
  },
  {
    // bd's lowest priority; the List already groups P4 (lo-806o).
    value: 4,
    label: 'P4',
    description: 'Backlog — someday',
    selected: 'bg-shell-wash text-shell-fg border-shell-fg font-medium',
    unselected: `${priorityChipUnselectedClass} hover:text-shell-fg hover:border-shell-fg`,
  },
];

interface PrioritySelectorProps {
  /** null = nothing selected (the bead editor while a bead loads, lo-beb0). */
  value: number | null;
  onChange: (priority: number) => void;
}

export function PrioritySelector({ value, onChange }: PrioritySelectorProps) {
  return (
    <div className="flex gap-1" data-testid="priority-selector">
      {PRIORITIES.map((p) => (
        <button
          key={p.value}
          type="button"
          onClick={() => onChange(p.value)}
          aria-pressed={value === p.value}
          className={`px-2.5 py-1 text-xs font-mono rounded border transition-colors ${
            value === p.value ? p.selected : p.unselected
          }`}
          title={p.description}
          data-testid={`priority-${p.label.toLowerCase()}`}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}
