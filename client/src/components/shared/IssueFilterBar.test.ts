import { describe, it, expect } from 'vitest';
import { applyIssueFilters, hasActiveFilters, type IssueFilters } from './IssueFilterBar';
import type { RecentIssue } from '../../lib/api';

function issue(partial: Partial<RecentIssue> & Pick<RecentIssue, 'id' | 'title'>): RecentIssue {
  return {
    status: 'open',
    priority: 'P2',
    type: 'task',
    labels: [],
    ...partial,
  };
}

const EMPTY: IssueFilters = {
  labels: [],
  priorities: [],
  owners: [],
  statuses: [],
  readyOnly: false,
  query: '',
};

const ISSUES: RecentIssue[] = [
  issue({ id: 'lo-aaaa', title: 'Fix the canvas paste bug' }),
  issue({ id: 'lo-bbbb', title: 'Add sortable date column' }),
  issue({ id: 'lo-cccc', title: 'Kanban drag improvements' }),
];

describe('applyIssueFilters — query [lo-63ok]', () => {
  it('returns all issues for an empty query', () => {
    expect(applyIssueFilters(ISSUES, EMPTY)).toHaveLength(3);
  });

  it('matches by title substring, case-insensitive', () => {
    const r = applyIssueFilters(ISSUES, { ...EMPTY, query: 'CANVAS' });
    expect(r.map((i) => i.id)).toEqual(['lo-aaaa']);
  });

  it('matches by id substring', () => {
    const r = applyIssueFilters(ISSUES, { ...EMPTY, query: 'bbbb' });
    expect(r.map((i) => i.id)).toEqual(['lo-bbbb']);
  });

  it('ignores surrounding whitespace and returns nothing on no match', () => {
    expect(applyIssueFilters(ISSUES, { ...EMPTY, query: '   ' })).toHaveLength(3);
    expect(applyIssueFilters(ISSUES, { ...EMPTY, query: 'zzzzz' })).toHaveLength(0);
  });

  it('AND-combines query with other filters', () => {
    const filters: IssueFilters = { ...EMPTY, query: 'lo-', priorities: ['P0'] };
    // none are P0, so query + priority together yield nothing
    expect(applyIssueFilters(ISSUES, filters)).toHaveLength(0);
  });

  it('counts a non-empty query as an active filter', () => {
    expect(hasActiveFilters({ ...EMPTY, query: 'canvas' })).toBe(true);
    expect(hasActiveFilters({ ...EMPTY, query: '   ' })).toBe(false);
    expect(hasActiveFilters(EMPTY)).toBe(false);
  });
});
