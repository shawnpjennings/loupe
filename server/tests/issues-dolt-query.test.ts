import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * lo-2h4b — direct Dolt query path for the full issue list, with bd-CLI
 * fallback. These tests cover the mapping/filter and, critically, the safety
 * guards: any doubt (no port/db, connection error, query error, empty result)
 * must return null so the caller falls back to bd rather than caching bad data.
 */

vi.mock('node:fs', () => ({ readFileSync: vi.fn() }));
vi.mock('mysql2/promise', () => ({ default: { createConnection: vi.fn() } }));

import { readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';
import { listAllIssuesFast } from '../src/services/issues-dolt-query.js';

const mockRead = vi.mocked(readFileSync);
const mockCreate = vi.mocked(mysql.createConnection);

function setupFs(opts: { port?: string | null; db?: string | null } = {}): void {
  const { port = '3307', db = 'beads_lo' } = opts;
  mockRead.mockImplementation((p: unknown) => {
    const s = String(p);
    if (s.endsWith('config.yaml')) {
      if (port === null) return '# no port\n';
      return `dolt.port: ${port}\n`;
    }
    if (s.endsWith('metadata.json')) {
      return JSON.stringify(db === null ? {} : { dolt_database: db });
    }
    throw new Error('ENOENT');
  });
}

function fakeConn(issueRows: unknown[], labelRows: unknown[]) {
  return {
    query: vi.fn(async (sql: string) => {
      if (String(sql).includes('FROM issues')) return [issueRows];
      if (String(sql).includes('FROM labels')) return [labelRows];
      return [[]];
    }),
    end: vi.fn(async () => {}),
  };
}

const ROOT = '/fake/workspace';

describe('listAllIssuesFast (lo-2h4b)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('maps rows to bd shape, groups labels, formats owner + created_at', async () => {
    setupFs();
    mockCreate.mockResolvedValue(
      fakeConn(
        [
          {
            id: 'lo-a',
            title: 'A',
            description: 'desc',
            status: 'open',
            priority: 2,
            issue_type: 'bug',
            owner: 'alex',
            created_at: '2026-04-10 21:09:41',
          },
          {
            id: 'lo-b',
            title: 'B',
            description: null,
            status: 'closed',
            priority: 0,
            issue_type: 'task',
            owner: '', // empty → omitted (undefined), matching bd
            created_at: '2026-05-01 00:00:00',
          },
        ],
        [
          { issue_id: 'lo-a', label: 'ui' },
          { issue_id: 'lo-a', label: 'mobile' },
        ],
      ) as unknown as mysql.Connection,
    );

    const res = await listAllIssuesFast(ROOT);
    expect(res).not.toBeNull();
    expect(res).toHaveLength(2);
    const a = res![0] as Record<string, unknown>;
    expect(a).toMatchObject({
      id: 'lo-a',
      title: 'A',
      status: 'open',
      priority: 2,
      issue_type: 'bug',
      owner: 'alex',
      created_at: '2026-04-10T21:09:41Z',
      labels: ['ui', 'mobile'],
    });
    const b = res![1] as Record<string, unknown>;
    expect(b.owner).toBeUndefined(); // empty owner omitted like bd
    expect(b.labels).toEqual([]);
    expect(b.description).toBeUndefined(); // null/empty description omitted like bd
    expect(a.description).toBe('desc'); // non-empty description preserved
  });

  it('zero-label row → labels: [] and null/non-string label rows are dropped (lo-357j)', async () => {
    setupFs();
    mockCreate.mockResolvedValue(
      fakeConn(
        [
          {
            id: 'lo-nolabel',
            title: 'No labels',
            description: null,
            status: 'open',
            priority: 2,
            issue_type: 'bug',
            owner: null,
            created_at: '2026-10-09 00:00:00',
          },
          {
            id: 'lo-nulllabel',
            title: 'Null label row',
            description: null,
            status: 'open',
            priority: 2,
            issue_type: 'bug',
            owner: null,
            created_at: '2026-10-08 00:00:00',
          },
        ],
        [
          { issue_id: 'lo-nulllabel', label: null },
          { issue_id: 'lo-nulllabel', label: 'ui' },
        ],
      ) as unknown as mysql.Connection,
    );

    const res = await listAllIssuesFast(ROOT);
    expect(res).not.toBeNull();
    for (const issue of res!) {
      const labels = (issue as unknown as { labels: unknown }).labels;
      expect(Array.isArray(labels)).toBe(true);
      expect((labels as unknown[]).every((l) => typeof l === 'string')).toBe(true);
    }
    expect(res![0].labels).toEqual([]);
    expect(res![1].labels).toEqual(['ui']);
  });

  it('applies bd default filter (excludes infra types / templates / ephemeral)', async () => {
    setupFs();
    const conn = fakeConn(
      [
        {
          id: 'lo-a',
          title: 'A',
          status: 'open',
          priority: 2,
          issue_type: 'bug',
          created_at: '2026-01-01 00:00:00',
          description: '',
          owner: 'x',
        },
      ],
      [],
    );
    mockCreate.mockResolvedValue(conn as unknown as mysql.Connection);
    await listAllIssuesFast(ROOT);
    const issuesSql = conn.query.mock.calls
      .map((c) => String(c[0]))
      .find((s) => s.includes('FROM issues'))!;
    expect(issuesSql).toMatch(/is_template/);
    expect(issuesSql).toMatch(/ephemeral/);
    expect(issuesSql).toMatch(/issue_type NOT IN/);
  });

  it('returns null on an empty result (guard against caching [])', async () => {
    setupFs();
    mockCreate.mockResolvedValue(fakeConn([], []) as unknown as mysql.Connection);
    expect(await listAllIssuesFast(ROOT)).toBeNull();
  });

  it('returns null on connection failure', async () => {
    setupFs();
    mockCreate.mockRejectedValue(new Error('ECONNREFUSED'));
    expect(await listAllIssuesFast(ROOT)).toBeNull();
  });

  it('returns null when no port resolvable (embedded mode)', async () => {
    setupFs({ port: null });
    // metadata has db but no dolt_server_port either
    mockRead.mockImplementation((p: unknown) => {
      const s = String(p);
      if (s.endsWith('config.yaml')) return '# no port\n';
      if (s.endsWith('metadata.json')) return JSON.stringify({ dolt_database: 'beads_lo' });
      throw new Error('ENOENT');
    });
    expect(await listAllIssuesFast(ROOT)).toBeNull();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('returns null when no database name in metadata', async () => {
    setupFs({ db: null });
    expect(await listAllIssuesFast(ROOT)).toBeNull();
    expect(mockCreate).not.toHaveBeenCalled();
  });
});
