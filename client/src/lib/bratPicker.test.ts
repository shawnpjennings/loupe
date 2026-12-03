import { describe, it, expect } from 'vitest';
import { computeBratCandidates } from './bratPicker';
import type { RecentIssue } from './api';

const make = (id: string, over: Partial<RecentIssue> = {}): RecentIssue => ({
  id,
  title: `T ${id}`,
  status: 'open',
  priority: '2',
  type: 'task',
  labels: [],
  ...over,
});

describe('computeBratCandidates', () => {
  it('excludes the epic itself', () => {
    const issues = [make('lo-epic', { type: 'epic' }), make('lo-a')];
    const out = computeBratCandidates({
      issues,
      epicId: 'lo-epic',
      existingChildIds: [],
      query: '',
    });
    expect(out.map((c) => c.issue.id)).toEqual(['lo-a']);
  });

  it('excludes beads already children of this epic (by existingChildIds)', () => {
    const issues = [make('lo-a'), make('lo-b')];
    const out = computeBratCandidates({
      issues,
      epicId: 'lo-epic',
      existingChildIds: ['lo-a'],
      query: '',
    });
    expect(out.map((c) => c.issue.id)).toEqual(['lo-b']);
  });

  it('excludes beads already children of this epic (by parent edge)', () => {
    const issues = [make('lo-a', { parent_id: 'lo-epic' }), make('lo-b')];
    const out = computeBratCandidates({
      issues,
      epicId: 'lo-epic',
      existingChildIds: [],
      query: '',
    });
    expect(out.map((c) => c.issue.id)).toEqual(['lo-b']);
  });

  it('excludes closed beads', () => {
    const issues = [make('lo-a', { status: 'closed' }), make('lo-b')];
    const out = computeBratCandidates({
      issues,
      epicId: 'lo-epic',
      existingChildIds: [],
      query: '',
    });
    expect(out.map((c) => c.issue.id)).toEqual(['lo-b']);
  });

  it('marks beads with a different parent as non-selectable, kept visible', () => {
    const issues = [make('lo-a', { parent_id: 'lo-other' }), make('lo-b')];
    const out = computeBratCandidates({
      issues,
      epicId: 'lo-epic',
      existingChildIds: [],
      query: '',
    });
    const a = out.find((c) => c.issue.id === 'lo-a')!;
    const b = out.find((c) => c.issue.id === 'lo-b')!;
    expect(a.selectable).toBe(false);
    expect(a.parentedTo).toBe('lo-other');
    expect(b.selectable).toBe(true);
    expect(b.parentedTo).toBeUndefined();
  });

  it('filters by id+title query (case-insensitive)', () => {
    const issues = [
      make('lo-aaa', { title: 'Fix login' }),
      make('lo-bbb', { title: 'Add dashboard' }),
    ];
    expect(
      computeBratCandidates({
        issues,
        epicId: 'lo-epic',
        existingChildIds: [],
        query: 'LOGIN',
      }).map((c) => c.issue.id),
    ).toEqual(['lo-aaa']);
    expect(
      computeBratCandidates({
        issues,
        epicId: 'lo-epic',
        existingChildIds: [],
        query: 'lo-bbb',
      }).map((c) => c.issue.id),
    ).toEqual(['lo-bbb']);
  });

  it('returns empty when nothing is selectable/visible', () => {
    const issues = [make('lo-epic', { type: 'epic' })];
    const out = computeBratCandidates({
      issues,
      epicId: 'lo-epic',
      existingChildIds: [],
      query: '',
    });
    expect(out).toEqual([]);
  });
});
