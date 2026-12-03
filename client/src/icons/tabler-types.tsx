/**
 * Tabler issue-type icons — user-specified bead type vocabulary.
 * Inlined (no npm) so sizing matches the type picker grid.
 */

import type { ReactElement, ReactNode } from 'react';
import type { IssueType } from '../components/IssueForm/typeFields';

export interface TablerTypeIconProps {
  size?: number;
  strokeWidth?: number;
  className?: string;
}

function TablerTypeIcon({
  size = 24,
  strokeWidth = 1,
  className,
  children,
}: TablerTypeIconProps & { children: ReactNode }): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {children}
    </svg>
  );
}

/** Bug — tabler-bug */
export function IconTypeBug({
  size = 24,
  strokeWidth = 1,
  className,
}: TablerTypeIconProps): ReactElement {
  return (
    <TablerTypeIcon size={size} strokeWidth={strokeWidth} className={className}>
      <path d="M9 9v-1a3 3 0 0 1 6 0v1" />
      <path d="M8 9h8a6 6 0 0 1 1 3v3a5 5 0 0 1 -10 0v-3a6 6 0 0 1 1 -3" />
      <path d="M3 13l4 0" />
      <path d="M17 13l4 0" />
      <path d="M12 20l0 -6" />
      <path d="M4 19l3.35 -2" />
      <path d="M20 19l-3.35 -2" />
      <path d="M4 7l3.75 2.4" />
      <path d="M20 7l-3.75 2.4" />
    </TablerTypeIcon>
  );
}

/** Task — tabler-list-check */
export function IconTypeTask({
  size = 24,
  strokeWidth = 1,
  className,
}: TablerTypeIconProps): ReactElement {
  return (
    <TablerTypeIcon size={size} strokeWidth={strokeWidth} className={className}>
      <path d="M3.5 5.5l1.5 1.5l2.5 -2.5" />
      <path d="M3.5 11.5l1.5 1.5l2.5 -2.5" />
      <path d="M3.5 17.5l1.5 1.5l2.5 -2.5" />
      <path d="M11 6l9 0" />
      <path d="M11 12l9 0" />
      <path d="M11 18l9 0" />
    </TablerTypeIcon>
  );
}

/** Feature — tabler-north-star */
export function IconTypeFeature({
  size = 24,
  strokeWidth = 1,
  className,
}: TablerTypeIconProps): ReactElement {
  return (
    <TablerTypeIcon size={size} strokeWidth={strokeWidth} className={className}>
      <path d="M3 12h18" />
      <path d="M12 21v-18" />
      <path d="M7.5 7.5l9 9" />
      <path d="M7.5 16.5l9 -9" />
    </TablerTypeIcon>
  );
}

/** Epic — tabler-shield-half */
export function IconTypeEpic({
  size = 24,
  strokeWidth = 1,
  className,
}: TablerTypeIconProps): ReactElement {
  return (
    <TablerTypeIcon size={size} strokeWidth={strokeWidth} className={className}>
      <path d="M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1 -8.5 15a12 12 0 0 1 -8.5 -15a12 12 0 0 0 8.5 -3" />
      <path d="M12 3v18" />
    </TablerTypeIcon>
  );
}

/** Chore — tabler-lawn-mower */
export function IconTypeChore({
  size = 24,
  strokeWidth = 1,
  className,
}: TablerTypeIconProps): ReactElement {
  return (
    <TablerTypeIcon size={size} strokeWidth={strokeWidth} className={className}>
      <path d="M6 11h5.38a1 1 0 0 1 .9 .55l.72 1.45h5a1 1 0 0 1 1 1v2" />
      <path d="M3 4h1.13a1 1 0 0 1 1 .86l1.59 11.14" />
      <path d="M17 18h-8" />
      <path d="M9 18a2 2 0 1 1 -4 0a2 2 0 0 1 4 0" />
      <path d="M21 18a2 2 0 1 1 -4 0a2 2 0 0 1 4 0" />
    </TablerTypeIcon>
  );
}

/** Decision — tabler-scale */
export function IconTypeDecision({
  size = 24,
  strokeWidth = 1,
  className,
}: TablerTypeIconProps): ReactElement {
  return (
    <TablerTypeIcon size={size} strokeWidth={strokeWidth} className={className}>
      <path d="M7 20l10 0" />
      <path d="M6 6l6 -1l6 1" />
      <path d="M12 3l0 17" />
      <path d="M9 12l-3 -6l-3 6a3 3 0 0 0 6 0" />
      <path d="M21 12l-3 -6l-3 6a3 3 0 0 0 6 0" />
    </TablerTypeIcon>
  );
}

export type TypeIconComponent = (props: TablerTypeIconProps) => ReactElement;

export const TYPE_TABLER_ICONS: Record<IssueType, TypeIconComponent> = {
  bug: IconTypeBug,
  task: IconTypeTask,
  feature: IconTypeFeature,
  epic: IconTypeEpic,
  chore: IconTypeChore,
  decision: IconTypeDecision,
};
