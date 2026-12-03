import { describe, it, expect } from 'vitest';
import { sortIssues } from './beadSort';
import type { RecentIssue } from './api';

const make = (id: string, over: Partial<RecentIssue> & Record<string, unknown> = {}): RecentIssue =>
  ({
    id,
    title: `T ${id}`,
    status: 'open',
    priority: '2',
    type: 'task',
    labels: [],
    ...over,
  }) as RecentIssue;

describe('sortIssues', () => {
  it('priority: P0→P3, ties broken by id; non-mutating', () => {
    const input = [
      make('lo-c', { priority: '3' }),
      make('lo-a', { priority: '0' }),
      make('lo-d', { priority: '1' }),
      make('lo-b', { priority: '0' }),
    ];
    const out = sortIssues(input, 'priority');
    expect(out.map((i) => i.id)).toEqual(['lo-a', 'lo-b', 'lo-d', 'lo-c']);
    // original untouched
    expect(input.map((i) => i.id)).toEqual(['lo-c', 'lo-a', 'lo-d', 'lo-b']);
  });

  it('updated: most-recent first', () => {
    const input = [
      make('lo-a', { updated_at: '2026-01-01' }),
      make('lo-b', { updated_at: '2026-06-01' }),
      make('lo-c', { updated_at: '2026-03-01' }),
    ];
    expect(sortIssues(input, 'updated').map((i) => i.id)).toEqual(['lo-b', 'lo-c', 'lo-a']);
  });

  it('created: most-recent first; missing dates sort last', () => {
    const input = [
      make('lo-a', { created_at: '2026-02-01' }),
      make('lo-b'), // no created_at
      make('lo-c', { created_at: '2026-05-01' }),
    ];
    expect(sortIssues(input, 'created').map((i) => i.id)).toEqual(['lo-c', 'lo-a', 'lo-b']);
  });

  it('title: A–Z', () => {
    const input = [
      make('lo-1', { title: 'Zebra' }),
      make('lo-2', { title: 'apple' }),
      make('lo-3', { title: 'Mango' }),
    ];
    expect(sortIssues(input, 'title').map((i) => i.title)).toEqual(['apple', 'Mango', 'Zebra']);
  });

  it('id: ascending', () => {
    const input = [make('lo-zzz'), make('lo-aaa'), make('lo-mmm')];
    expect(sortIssues(input, 'id').map((i) => i.id)).toEqual(['lo-aaa', 'lo-mmm', 'lo-zzz']);
  });
});
