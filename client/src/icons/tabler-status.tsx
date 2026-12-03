/**
 * Tabler status icons — user-specified bead status vocabulary.
 * Inlined (no npm) so sizing matches canvas toolbar icons.
 */

import type { ReactElement, ReactNode } from 'react';
import type { BeadStatus } from '../lib/beadStatus';

export interface TablerIconProps {
  size?: number;
  className?: string;
}

function TablerStrokeIcon({
  size = 24,
  className,
  children,
}: TablerIconProps & { children: ReactNode }): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {children}
    </svg>
  );
}

function TablerFillIcon({
  size = 24,
  className,
  children,
}: TablerIconProps & { children: ReactNode }): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden
    >
      {children}
    </svg>
  );
}

/** Open — tabler-circle */
export function IconStatusOpen({ size = 24, className }: TablerIconProps): ReactElement {
  return (
    <TablerStrokeIcon size={size} className={className}>
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0" />
    </TablerStrokeIcon>
  );
}

/** In progress — tabler-circle-half-2 */
export function IconStatusInProgress({ size = 24, className }: TablerIconProps): ReactElement {
  return (
    <TablerStrokeIcon size={size} className={className}>
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0" />
      <path d="M12 3v18" />
      <path d="M12 14l7 -7" />
      <path d="M12 19l8.5 -8.5" />
      <path d="M12 9l4.5 -4.5" />
    </TablerStrokeIcon>
  );
}

/** Closed — tabler-circle (filled) */
export function IconStatusClosed({ size = 24, className }: TablerIconProps): ReactElement {
  return (
    <TablerFillIcon size={size} className={className}>
      <path d="M7 3.34a10 10 0 1 1 -4.995 8.984l-.005 -.324l.005 -.324a10 10 0 0 1 4.995 -8.336z" />
    </TablerFillIcon>
  );
}

/** Deferred — tabler-circle-asterisk */
export function IconStatusDeferred({ size = 24, className }: TablerIconProps): ReactElement {
  return (
    <TablerStrokeIcon size={size} className={className}>
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" />
      <path d="M12 8.5v7" />
      <path d="M9 10l6 4" />
      <path d="M9 14l6 -4" />
    </TablerStrokeIcon>
  );
}

/** Blocked — tabler-exclamation-circle */
export function IconStatusBlocked({ size = 24, className }: TablerIconProps): ReactElement {
  return (
    <TablerStrokeIcon size={size} className={className}>
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0" />
      <path d="M12 9v4" />
      <path d="M12 16v.01" />
    </TablerStrokeIcon>
  );
}

export type StatusIconComponent = (props: TablerIconProps) => ReactElement;

export const STATUS_TABLER_ICONS: Record<BeadStatus, StatusIconComponent> = {
  open: IconStatusOpen,
  in_progress: IconStatusInProgress,
  closed: IconStatusClosed,
  blocked: IconStatusBlocked,
  deferred: IconStatusDeferred,
};

/* Alternates (swap in STATUS_TABLER_ICONS if preferred):
 * closed → IconStatusClosedCheck (tabler-circle-check)
 * deferred → IconStatusDeferredArrow (tabler-circle-open-arrow-right)
 * blocked → IconStatusBlockedX (tabler-circle-letter-x)
 */

export function IconStatusClosedCheck({ size = 24, className }: TablerIconProps): ReactElement {
  return (
    <TablerStrokeIcon size={size} className={className}>
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0" />
      <path d="M9 12l2 2l4 -4" />
    </TablerStrokeIcon>
  );
}

export function IconStatusDeferredArrow({ size = 24, className }: TablerIconProps): ReactElement {
  return (
    <TablerStrokeIcon size={size} className={className}>
      <path d="M3.934 8.002a9 9 0 1 1 -.934 3.998h13" />
      <path d="M12 8l4 4l-4 4" />
    </TablerStrokeIcon>
  );
}

export function IconStatusBlockedX({ size = 24, className }: TablerIconProps): ReactElement {
  return (
    <TablerStrokeIcon size={size} className={className}>
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0" />
      <path d="M10 8l4 8" />
      <path d="M10 16l4 -8" />
    </TablerStrokeIcon>
  );
}
