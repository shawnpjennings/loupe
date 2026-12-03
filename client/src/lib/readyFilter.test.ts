import { describe, it, expect } from 'vitest';
import { isReadyIssue, normalizePriorityLabel } from './readyFilter';
import type { RecentIssue } from './api';

function issue(status: string): RecentIssue {
  return {
    id: 'lo-test',
    title: 'Test',
    status,
    priority: '2',
    type: 'task',
    labels: [],
  };
}

describe('normalizePriorityLabel', () => {
  it('maps numeric and P-label priorities', () => {
    expect(normalizePriorityLabel('0')).toBe('P0');
    expect(normalizePriorityLabel('2')).toBe('P2');
    expect(normalizePriorityLabel('P1')).toBe('P1');
    expect(normalizePriorityLabel('p3')).toBe('P3');
  });
});

describe('isReadyIssue', () => {
  it('treats open status as ready', () => {
    expect(isReadyIssue(issue('open'))).toBe(true);
  });

  it('excludes in_progress, blocked, and closed', () => {
    expect(isReadyIssue(issue('in_progress'))).toBe(false);
    expect(isReadyIssue(issue('blocked'))).toBe(false);
    expect(isReadyIssue(issue('closed'))).toBe(false);
  });
});
