import { formatBeadStatus } from '../../lib/beadStatus';

interface StatusSectionLabelProps {
  status: string;
  className?: string;
}

/** Status section title — matches Kanban column headers (Sora, white, uppercase). */
export function StatusSectionLabel({ status, className }: StatusSectionLabelProps) {
  return (
    <span
      className={`text-[10px] font-body font-semibold text-shell-fg uppercase tracking-[0.16em] ${className ?? ''}`.trim()}
    >
      {formatBeadStatus(status)}
    </span>
  );
}
