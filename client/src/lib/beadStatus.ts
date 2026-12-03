/** Canonical bd issue statuses shown in Loupe UI. */
export const BEAD_STATUSES = ['open', 'in_progress', 'blocked', 'closed', 'deferred'] as const;

export type BeadStatus = (typeof BEAD_STATUSES)[number];

export const STATUS_LABELS: Record<string, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  blocked: 'Blocked',
  closed: 'Closed',
  deferred: 'Deferred',
};

export function formatBeadStatus(status: string): string {
  if (STATUS_LABELS[status]) return STATUS_LABELS[status];
  return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Muted glyph tint per status — small marks only, not full pill backgrounds. */
export function beadStatusGlyphClass(status: string): string {
  switch (status) {
    case 'open':
      return 'text-shell-fg';
    case 'in_progress':
      return 'text-status-progress';
    case 'blocked':
      return 'text-status-blocked';
    case 'closed':
    case 'deferred':
      return 'text-shell-faint';
    default:
      return 'text-shell-muted';
  }
}

/** @deprecated Use beadStatusGlyphClass — kept for list table text tint. */
export function beadStatusColorClass(status: string): string {
  return beadStatusGlyphClass(status);
}
