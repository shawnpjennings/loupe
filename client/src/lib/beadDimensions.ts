import type { RecentIssue } from './api';

/** The sort/column dimensions shared by the Table and the List (lo-xwj0). */
export type SortField = 'id' | 'title' | 'status' | 'priority' | 'type' | 'updated' | 'epic';

export interface DimOption {
  key: SortField;
  label: string;
  /** Grouping dimension with no real column (EPIC). */
  noColumn?: boolean;
}

/** Sort-row order (left→right) — mirrors the Table column order, EPIC last. */
export const SORT_DIMENSIONS: DimOption[] = [
  { key: 'id', label: 'ID' },
  { key: 'title', label: 'TITLE' },
  { key: 'status', label: 'STATUS' },
  { key: 'priority', label: 'PRIORITY' },
  { key: 'type', label: 'TYPE' },
  { key: 'updated', label: 'DATE' },
  { key: 'epic', label: 'EPIC', noColumn: true },
];

export const STATUS_VALUES = [
  { value: 'open', label: 'OPEN' },
  { value: 'in_progress', label: 'IN PROGRESS' },
  { value: 'blocked', label: 'BLOCKED' },
  { value: 'deferred', label: 'DEFERRED' },
  { value: 'closed', label: 'CLOSED' },
];

export const PRIORITY_VALUES = [
  { value: '0', label: 'P0' },
  { value: '1', label: 'P1' },
  { value: '2', label: 'P2' },
  { value: '3', label: 'P3' },
  { value: '4', label: 'P4' },
];

/** Discrete values of a dimension, for the FILTER row. null = no child values. */
export function dimensionValues(
  field: SortField,
  issues: RecentIssue[],
): { value: string; label: string }[] | null {
  switch (field) {
    case 'status':
      return STATUS_VALUES;
    case 'priority':
      return PRIORITY_VALUES;
    case 'type':
      return [...new Set(issues.map((i) => i.type).filter(Boolean))]
        .sort()
        .map((t) => ({ value: t, label: t.toUpperCase() }));
    default:
      return null;
  }
}

/** The value of `field` for one issue (used for filtering + grouping). */
export function issueDimValue(issue: RecentIssue, field: SortField): string {
  switch (field) {
    case 'status':
      return issue.status;
    case 'priority':
      return String(Number(issue.priority));
    case 'type':
      return issue.type;
    default:
      return '';
  }
}

/** Dimensions that render as a grouped accordion in the List (lo-xwj0). */
export function isGroupedDimension(field: SortField): boolean {
  return field === 'status' || field === 'priority' || field === 'type';
}

const STATUS_ORDER: Record<string, number> = { open: 0, in_progress: 1, blocked: 2, closed: 3 };

/** Sort issues by a dimension + direction. Null-guarded comparators (lo-g2y3). */
export function sortByDimension(
  issues: RecentIssue[],
  field: SortField,
  dir: 'asc' | 'desc',
): RecentIssue[] {
  const items = [...issues];
  items.sort((a, b) => {
    let cmp = 0;
    switch (field) {
      case 'id':
        cmp = (a.id ?? '').localeCompare(b.id ?? '');
        break;
      case 'title':
        cmp = (a.title ?? '').localeCompare(b.title ?? '');
        break;
      case 'status':
        cmp = (STATUS_ORDER[a.status] ?? 99) - (STATUS_ORDER[b.status] ?? 99);
        break;
      case 'priority':
        cmp = Number(a.priority) - Number(b.priority);
        break;
      case 'type':
        cmp = (a.type ?? '').localeCompare(b.type ?? '');
        break;
      case 'updated':
        cmp = (a.updated_at ?? '').localeCompare(b.updated_at ?? '');
        break;
    }
    if (cmp === 0) cmp = (a.id ?? '').localeCompare(b.id ?? ''); // stable tiebreak
    return dir === 'asc' ? cmp : -cmp;
  });
  return items;
}

export interface DimSection {
  key: string;
  label: string;
  issues: RecentIssue[];
}

/**
 * Ordered accordion sections for a grouped dimension. STATUS/PRIORITY use a
 * fixed canonical order; TYPE is derived from the data. Pre-sorted issues are
 * bucketed in arrival order so the active sort still orders within a section.
 */
export function groupSections(field: SortField, sortedIssues: RecentIssue[]): DimSection[] {
  let order: { value: string; label: string }[];
  if (field === 'type') {
    order = dimensionValues('type', sortedIssues) ?? [];
  } else {
    order = field === 'priority' ? PRIORITY_VALUES : STATUS_VALUES;
  }
  const buckets = new Map<string, RecentIssue[]>(order.map((o) => [o.value, []]));
  for (const issue of sortedIssues) {
    const v = issueDimValue(issue, field);
    const bucket = buckets.get(v);
    if (bucket) bucket.push(issue);
    else buckets.set(v, [issue]); // value outside the canonical set → its own section
  }
  // Re-derive the order for the catch-all case (type already covers all values).
  const keys = order.map((o) => o.value);
  for (const k of buckets.keys()) if (!keys.includes(k)) keys.push(k);
  return keys.map((k) => ({
    key: k,
    label: order.find((o) => o.value === k)?.label ?? k.toUpperCase(),
    issues: buckets.get(k) ?? [],
  }));
}
