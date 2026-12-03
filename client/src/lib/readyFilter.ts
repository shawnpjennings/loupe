import type { RecentIssue } from './api';

/** Normalize bd priority to P0–P4 for filter matching. */
export function normalizePriorityLabel(priority: string): string {
  const upper = priority.toUpperCase();
  if (/^P[0-4]$/.test(upper)) return upper;
  const n = Number(priority);
  if (!Number.isNaN(n) && n >= 0 && n <= 4) return `P${n}`;
  return priority;
}

/**
 * Client-side approximation of `bd ready` until list API includes dependency edges.
 * Open issues are treated as unblocked work; in_progress / blocked / closed are excluded.
 */
export function isReadyIssue(issue: RecentIssue): boolean {
  return issue.status === 'open';
}
