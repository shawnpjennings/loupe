import type { RecentIssue } from './api';

/** How the left sidebar's bead list is ordered (within each status/epic group). */
export type BeadSortField = 'priority' | 'updated' | 'created' | 'title' | 'id';

export const BEAD_SORT_OPTIONS: { value: BeadSortField; label: string }[] = [
  { value: 'priority', label: 'Priority' },
  { value: 'updated', label: 'Recently updated' },
  { value: 'created', label: 'Recently created' },
  { value: 'title', label: 'Title (A–Z)' },
  { value: 'id', label: 'ID' },
];

export const DEFAULT_BEAD_SORT: BeadSortField = 'priority';

function ts(issue: RecentIssue, key: 'created_at' | 'updated_at'): string {
  return ((issue as RecentIssue & Record<string, unknown>)[key] as string | undefined) ?? '';
}

/**
 * Return a new array of issues ordered by the chosen field. Stable, non-mutating.
 * Date fields sort most-recent-first; priority sorts P0→P3; title/id ascending.
 * Ties fall back to id so the order is deterministic.
 */
export function sortIssues(issues: RecentIssue[], field: BeadSortField): RecentIssue[] {
  // Null-guarded: an undefined field would throw undefined.localeCompare (lo-g2y3).
  const byId = (a: RecentIssue, b: RecentIssue) => (a.id ?? '').localeCompare(b.id ?? '');
  const copy = [...issues];

  switch (field) {
    case 'priority':
      return copy.sort((a, b) => {
        const d = Number(a.priority) - Number(b.priority);
        return d !== 0 ? d : byId(a, b);
      });
    case 'updated':
      return copy.sort((a, b) => {
        const d = ts(b, 'updated_at').localeCompare(ts(a, 'updated_at'));
        return d !== 0 ? d : byId(a, b);
      });
    case 'created':
      return copy.sort((a, b) => {
        const d = ts(b, 'created_at').localeCompare(ts(a, 'created_at'));
        return d !== 0 ? d : byId(a, b);
      });
    case 'title':
      return copy.sort((a, b) => {
        const d = (a.title ?? '').localeCompare(b.title ?? '');
        return d !== 0 ? d : byId(a, b);
      });
    case 'id':
      return copy.sort(byId);
    default:
      return copy;
  }
}
