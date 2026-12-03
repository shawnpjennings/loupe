import { describe, it, expect } from 'vitest';
import { parseDottedId, compareBySuffix, buildEpicTree } from './epicTree';
import type { RecentIssue } from './api';

describe('parseDottedId', () => {
  it('returns null for non-dotted IDs', () => {
    expect(parseDottedId('lo-abc')).toBeNull();
    expect(parseDottedId('lo-v0n8')).toBeNull();
    expect(parseDottedId('proj-lv9y')).toBeNull();
  });

  it('returns parent and numeric suffix for dotted IDs', () => {
    expect(parseDottedId('lo-abc.1')).toEqual({ parent: 'lo-abc', suffix: 1 });
    expect(parseDottedId('proj-lv9y.10')).toEqual({ parent: 'proj-lv9y', suffix: 10 });
  });

  it('uses longest-prefix match for nested-looking IDs', () => {
    // bd does not officially support nested children; treat lo-abc.1.2 as child of lo-abc.1
    expect(parseDottedId('lo-abc.1.2')).toEqual({ parent: 'lo-abc.1', suffix: 2 });
  });

  it('returns null when suffix is not numeric', () => {
    expect(parseDottedId('lo-abc.foo')).toBeNull();
  });
});

describe('compareBySuffix', () => {
  it('sorts dotted IDs numerically by suffix', () => {
    const ids = ['lo-abc.10', 'lo-abc.1', 'lo-abc.2'];
    const sorted = [...ids].sort(compareBySuffix);
    expect(sorted).toEqual(['lo-abc.1', 'lo-abc.2', 'lo-abc.10']);
  });

  it('treats non-dotted IDs as suffix=0 (sorted first)', () => {
    const ids = ['lo-abc.2', 'lo-abc', 'lo-abc.1'];
    const sorted = [...ids].sort(compareBySuffix);
    expect(sorted).toEqual(['lo-abc', 'lo-abc.1', 'lo-abc.2']);
  });

  it('falls back to lex compare when suffixes are equal', () => {
    const ids = ['lo-zzz.1', 'lo-aaa.1'];
    const sorted = [...ids].sort(compareBySuffix);
    expect(sorted).toEqual(['lo-aaa.1', 'lo-zzz.1']);
  });
});

const make = (id: string, type = 'task', priority = '2', status = 'open'): RecentIssue => ({
  id,
  title: `T ${id}`,
  status,
  priority,
  type,
  labels: [],
});

describe('buildEpicTree', () => {
  it('groups dotted children under their parent epic', () => {
    const issues: RecentIssue[] = [
      make('lo-abc', 'epic', '1'),
      make('lo-abc.1'),
      make('lo-abc.2'),
      make('lo-xyz'),
    ];
    const tree = buildEpicTree(issues);
    expect(tree.epics).toHaveLength(1);
    expect(tree.epics[0].epic.id).toBe('lo-abc');
    expect(tree.epics[0].children.map((c) => c.id)).toEqual(['lo-abc.1', 'lo-abc.2']);
    expect(tree.loose.map((l) => l.id)).toEqual(['lo-xyz']);
  });

  it('keeps childless epics in epics with empty children array', () => {
    const issues: RecentIssue[] = [make('lo-empty', 'epic', '1')];
    const tree = buildEpicTree(issues);
    expect(tree.epics).toHaveLength(1);
    expect(tree.epics[0].children).toEqual([]);
  });

  it('places children of missing parent into loose', () => {
    const issues: RecentIssue[] = [make('lo-orphan.1')];
    const tree = buildEpicTree(issues);
    expect(tree.epics).toEqual([]);
    expect(tree.loose.map((l) => l.id)).toEqual(['lo-orphan.1']);
  });

  it('sorts children numerically by suffix', () => {
    const issues: RecentIssue[] = [
      make('lo-abc', 'epic', '1'),
      make('lo-abc.10'),
      make('lo-abc.1'),
      make('lo-abc.2'),
    ];
    const tree = buildEpicTree(issues);
    expect(tree.epics[0].children.map((c) => c.id)).toEqual(['lo-abc.1', 'lo-abc.2', 'lo-abc.10']);
  });

  it('orders epics by priority asc then ID asc', () => {
    const issues: RecentIssue[] = [
      make('lo-zzz', 'epic', '2'),
      make('lo-aaa', 'epic', '1'),
      make('lo-mmm', 'epic', '1'),
    ];
    const tree = buildEpicTree(issues);
    expect(tree.epics.map((e) => e.epic.id)).toEqual(['lo-aaa', 'lo-mmm', 'lo-zzz']);
  });

  it('treats a non-epic with dotted children as an epic group anyway', () => {
    // Real data: a task can have children if someone runs `bd create --parent` against it.
    // We group by parent presence, not by issue_type.
    const issues: RecentIssue[] = [make('lo-task'), make('lo-task.1')];
    const tree = buildEpicTree(issues);
    expect(tree.epics).toHaveLength(1);
    expect(tree.epics[0].epic.id).toBe('lo-task');
  });

  it('groups non-dotted children by the real parent_id edge [lo-4g5f]', () => {
    // bd parent-child deps give children ordinary (non-dotted) IDs; the server
    // sets parent_id from that edge. buildEpicTree must group on parent_id, not
    // just dotted suffixes (the old behavior missed these entirely).
    const issues: RecentIssue[] = [
      make('lo-lfm', 'epic', '1'),
      { ...make('lo-ye2'), parent_id: 'lo-lfm' },
      { ...make('lo-6yj'), parent_id: 'lo-lfm' },
      make('lo-loose'),
    ];
    const tree = buildEpicTree(issues);
    expect(tree.epics).toHaveLength(1);
    expect(tree.epics[0].epic.id).toBe('lo-lfm');
    expect([...tree.epics[0].children.map((c) => c.id)].sort()).toEqual(['lo-6yj', 'lo-ye2']);
    expect(tree.loose.map((l) => l.id)).toEqual(['lo-loose']);
  });

  it('prefers parent_id over a misleading dotted suffix [lo-4g5f]', () => {
    const issues: RecentIssue[] = [
      make('lo-real', 'epic', '1'),
      { ...make('lo-other.1'), parent_id: 'lo-real' },
    ];
    const tree = buildEpicTree(issues);
    expect(tree.epics.map((e) => e.epic.id)).toEqual(['lo-real']);
    expect(tree.epics[0].children.map((c) => c.id)).toEqual(['lo-other.1']);
  });
});
