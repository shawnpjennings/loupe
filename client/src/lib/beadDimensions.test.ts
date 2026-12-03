import { describe, it, expect } from 'vitest';
import { groupSections, dimensionValues } from './beadDimensions';
import type { RecentIssue } from './api';

const issue = (id: string, priority: number): RecentIssue =>
  ({ id, title: id, status: 'open', priority: String(priority), type: 'task', labels: [] }) as RecentIssue;

describe('beadDimensions — priority labels (lo-zms5)', () => {
  it('labels every priority 0–4 as P<n>, including P4', () => {
    const issues = [0, 1, 2, 3, 4].map((p) => issue(`lo-${p}`, p));
    const sections = groupSections('priority', issues).filter((s) => s.issues.length > 0);
    expect(sections.map((s) => s.label)).toEqual(['P0', 'P1', 'P2', 'P3', 'P4']);
  });

  it('offers P4 in the priority filter values', () => {
    expect(dimensionValues('priority', [])?.map((v) => v.label)).toContain('P4');
  });
});
