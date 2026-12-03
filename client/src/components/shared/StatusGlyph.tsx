import type { BeadStatus } from '../../lib/beadStatus';
import { IconStatusOpen, STATUS_TABLER_ICONS } from '../../icons/tabler-status';

interface StatusGlyphProps {
  status: BeadStatus | string;
  size?: number;
  className?: string;
}

/** Bead status mark — Tabler circle icons; color via className or inherited currentColor. */
export function StatusGlyph({ status, size = 14, className }: StatusGlyphProps) {
  const Icon = STATUS_TABLER_ICONS[status as BeadStatus] ?? IconStatusOpen;
  return <Icon size={size} className={`shrink-0 text-shell-fg ${className ?? ''}`.trim()} />;
}
