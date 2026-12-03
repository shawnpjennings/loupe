import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { findBdBinary, getBdBinaryCandidates } from '../src/services/bd-cli.js';

// Mock child_process for bd CLI tests
vi.mock('node:child_process', () => ({
  execFile: vi.fn(),
}));

import { execFile } from 'node:child_process';
import {
  bdCreate,
  bdShow,
  bdShowJson,
  bdList,
  bdListAll,
  bdUpdate,
  bdHealthCheck,
  invalidateBdHealth,
} from '../src/services/bd-cli.js';

const mockExecFile = vi.mocked(execFile);

// Helper to set up execFile mock to resolve
function mockExecFileResolves(stdout: string, stderr = ''): void {
  mockExecFile.mockImplementation(
    (_cmd: unknown, _args: unknown, _opts: unknown, callback?: unknown) => {
      if (typeof callback === 'function') {
        (callback as (err: null, result: { stdout: string; stderr: string }) => void)(null, {
          stdout,
          stderr,
        });
      }
      // Return a mock ChildProcess
      return { pid: 1234 } as ReturnType<typeof execFile>;
    },
  );
}

// Helper to set up execFile mock to reject
function mockExecFileRejects(stderr: string, code = 1): void {
  mockExecFile.mockImplementation(
    (_cmd: unknown, _args: unknown, _opts: unknown, callback?: unknown) => {
      if (typeof callback === 'function') {
        const err = Object.assign(new Error('Command failed'), { stderr, code });
        (callback as (err: Error) => void)(err);
      }
      return { pid: 1234 } as ReturnType<typeof execFile>;
    },
  );
}

describe('findBdBinary', () => {
  const origEnv = process.env.BD_BIN;

  afterEach(() => {
    if (origEnv !== undefined) {
      process.env.BD_BIN = origEnv;
    } else {
      delete process.env.BD_BIN;
    }
  });

  it('returns a non-empty path when BD_BIN is not set', () => {
    delete process.env.BD_BIN;
    const result = findBdBinary();
    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
  });

  it('lists standard bd install candidates', () => {
    const candidates = getBdBinaryCandidates();
    expect(candidates.some((p) => p.includes('.local/bin/bd'))).toBe(true);
    expect(candidates.some((p) => p.endsWith('/bin/bd'))).toBe(true);
  });

  it('throws when BD_BIN points to non-existent path', () => {
    process.env.BD_BIN = '/nonexistent/path/bd';
    expect(() => findBdBinary()).toThrow('non-existent');
  });
});

describe('bdCreate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.BD_BIN;
  });

  it('calls bd with correct args', async () => {
    mockExecFileResolves('✓ Created issue: lo-abc\n  Title: Test bug\n');

    const id = await bdCreate({ title: 'Test bug', type: 'bug', priority: 2 });
    expect(id).toBe('lo-abc');

    // Verify execFile was invoked with the resolved bd binary
    expect(mockExecFile).toHaveBeenCalledOnce();
    const callArgs = mockExecFile.mock.calls[0] as unknown[];
    expect(String(callArgs[0])).toMatch(/\/bd$|^bd$/);
    const args = callArgs[1] as string[];
    expect(args).toContain('create');
    expect(args).toContain('Test bug');
    expect(args).toContain('--type');
    expect(args).toContain('bug');
    expect(args).toContain('--priority');
    expect(args).toContain('2');
  });

  it('passes labels as repeated --label flags', async () => {
    mockExecFileResolves('✓ Created issue: lo-xyz\n');

    await bdCreate({ title: 'Test', labels: ['ui', 'mobile'] });

    const callArgs = mockExecFile.mock.calls[0] as unknown[];
    const args = callArgs[1] as string[];
    const labelIndices = args.reduce<number[]>((acc, arg, i) => {
      if (arg === '--label') acc.push(i);
      return acc;
    }, []);
    expect(labelIndices).toHaveLength(2);
    expect(args[labelIndices[0] + 1]).toBe('ui');
    expect(args[labelIndices[1] + 1]).toBe('mobile');
  });

  it('passes an explicit id through as --id (lo-3lz1)', async () => {
    mockExecFileResolves('✓ Created issue: proj-foo\n');

    const id = await bdCreate({ title: 'Test', id: 'proj-foo' });
    expect(id).toBe('proj-foo');

    const callArgs = mockExecFile.mock.calls[0] as unknown[];
    const args = callArgs[1] as string[];
    const idIdx = args.indexOf('--id');
    expect(idIdx).toBeGreaterThan(-1);
    expect(args[idIdx + 1]).toBe('proj-foo');
  });

  it('omits --id when no id is provided (no regression, lo-3lz1)', async () => {
    mockExecFileResolves('✓ Created issue: lo-auto\n');

    await bdCreate({ title: 'Test' });

    const callArgs = mockExecFile.mock.calls[0] as unknown[];
    const args = callArgs[1] as string[];
    expect(args).not.toContain('--id');
  });

  it('fallback id parse keeps a hyphenated prefix and child suffix (lo-sy32)', async () => {
    mockExecFileResolves('created still-here-jzb.1 (title: x)\n');
    await expect(bdCreate({ title: 'Test' })).resolves.toBe('still-here-jzb.1');
  });

  it('throws with stderr message on non-zero exit', async () => {
    mockExecFileRejects('Error: database connection failed');

    await expect(bdCreate({ title: 'Test' })).rejects.toThrow('database connection failed');
  });
});

describe('bdShow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.BD_BIN;
  });

  it('calls bd show with the correct ID', async () => {
    mockExecFileResolves('lo-abc: Test issue\nStatus: open\n');

    const result = await bdShow('lo-abc');
    expect(result).toContain('lo-abc');

    const callArgs = mockExecFile.mock.calls[0] as unknown[];
    const args = callArgs[1] as string[];
    expect(args[0]).toBe('show');
    expect(args[1]).toBe('lo-abc');
  });
});

describe('bdList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.BD_BIN;
  });

  it('passes filters to bd list', async () => {
    mockExecFileResolves('lo-abc: Test\nlo-def: Test2\n');

    await bdList({ status: 'open', label: 'ui' });

    const callArgs = mockExecFile.mock.calls[0] as unknown[];
    const args = callArgs[1] as string[];
    expect(args).toContain('list');
    expect(args).toContain('--status');
    expect(args).toContain('open');
    expect(args).toContain('--label');
    expect(args).toContain('ui');
  });
});

describe('bdListAll (lo-357j)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.BD_BIN;
  });

  it('normalizes missing/null labels to [] (bd omits the key for zero-label beads)', async () => {
    mockExecFileResolves(
      JSON.stringify([
        { id: 'lo-a', title: 'A', status: 'open', priority: 2, issue_type: 'bug', labels: ['ui'] },
        { id: 'lo-b', title: 'B', status: 'open', priority: 2, issue_type: 'bug' },
        { id: 'lo-c', title: 'C', status: 'open', priority: 2, issue_type: 'bug', labels: null },
      ]),
    );

    const result = await bdListAll();
    expect(result.map((i) => i.labels)).toEqual([['ui'], [], []]);
  });

  it('normalizes labels in the { issues: [...] } envelope shape too', async () => {
    mockExecFileResolves(JSON.stringify({ issues: [{ id: 'lo-b', title: 'B', status: 'open' }] }));

    const result = await bdListAll();
    expect(result[0].labels).toEqual([]);
  });
});

describe('bdShowJson', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.BD_BIN;
  });

  it('calls bd with show <id> --json and returns parsed object', async () => {
    const jsonOutput = JSON.stringify([
      {
        id: 'lo-test1',
        title: 'Test bead',
        description: 'Some description',
        status: 'open',
        priority: 2,
        issue_type: 'bug',
        owner: 'test',
        created_at: '2026-01-01T00:00:00Z',
        created_by: 'test',
        updated_at: '2026-01-01T00:00:00Z',
        labels: ['ui'],
      },
    ]);
    mockExecFileResolves(jsonOutput);

    const result = await bdShowJson('lo-test1');
    expect(result.id).toBe('lo-test1');
    expect(result.title).toBe('Test bead');
    expect(result.priority).toBe(2);
    expect(result.labels).toEqual(['ui']);

    const callArgs = mockExecFile.mock.calls[0] as unknown[];
    const args = callArgs[1] as string[];
    expect(args).toEqual(['show', 'lo-test1', '--json']);
  });

  it('throws with descriptive message when bead not found', async () => {
    mockExecFileRejects('Error: No issue found with id lo-missing');

    await expect(bdShowJson('lo-missing')).rejects.toThrow('No issue found');
  });
});

describe('bdUpdate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.BD_BIN;
  });

  it('passes status and claim flags', async () => {
    mockExecFileResolves('✓ Updated issue: lo-abc\n');

    await bdUpdate('lo-abc', { status: 'closed', claim: true });

    const callArgs = mockExecFile.mock.calls[0] as unknown[];
    const args = callArgs[1] as string[];
    expect(args[0]).toBe('update');
    expect(args[1]).toBe('lo-abc');
    expect(args).toContain('--status');
    expect(args).toContain('closed');
    expect(args).toContain('--claim');
  });

  it('sends only --title flag when only title is provided', async () => {
    mockExecFileResolves('✓ Updated issue: lo-test1\n');

    await bdUpdate('lo-test1', { title: 'New title' });

    const callArgs = mockExecFile.mock.calls[0] as unknown[];
    const args = callArgs[1] as string[];
    expect(args).toContain('--title');
    expect(args).toContain('New title');
    expect(args).not.toContain('--status');
    expect(args).not.toContain('--priority');
    expect(args).not.toContain('--description');
  });

  it('sends only --status flag when only status is provided', async () => {
    mockExecFileResolves('✓ Updated issue: lo-test1\n');

    await bdUpdate('lo-test1', { status: 'in_progress' });

    const callArgs = mockExecFile.mock.calls[0] as unknown[];
    const args = callArgs[1] as string[];
    expect(args).toContain('--status');
    expect(args).toContain('in_progress');
    expect(args).not.toContain('--title');
    expect(args).not.toContain('--priority');
  });

  it('description with newlines uses execFile arg array (not shell string)', async () => {
    mockExecFileResolves('✓ Updated issue: lo-test1\n');

    const multilineDesc = 'Line 1\nLine 2\n## Heading\n- bullet';
    await bdUpdate('lo-test1', { description: multilineDesc });

    const callArgs = mockExecFile.mock.calls[0] as unknown[];
    const args = callArgs[1] as string[];
    // The description is passed as a single argument to execFile, not shell-interpolated
    expect(args).toContain('--description');
    const descIndex = args.indexOf('--description');
    expect(args[descIndex + 1]).toBe(multilineDesc);
  });

  it('passes labels as repeated --set-labels flags', async () => {
    mockExecFileResolves('✓ Updated issue: lo-test1\n');

    await bdUpdate('lo-test1', { labels: ['ui', 'mobile'] });

    const callArgs = mockExecFile.mock.calls[0] as unknown[];
    const args = callArgs[1] as string[];
    const labelIndices = args.reduce<number[]>((acc, arg, i) => {
      if (arg === '--set-labels') acc.push(i);
      return acc;
    }, []);
    expect(labelIndices).toHaveLength(2);
    expect(args[labelIndices[0] + 1]).toBe('ui');
    expect(args[labelIndices[1] + 1]).toBe('mobile');
  });

  it('throws when bd exits non-zero', async () => {
    mockExecFileRejects('Error: issue not found');

    await expect(bdUpdate('lo-missing', { title: 'test' })).rejects.toThrow('issue not found');
  });
});

describe('bdHealthCheck', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.BD_BIN;
    // Healthy results are cached per workspace (lo-6k1h) — start each test cold.
    invalidateBdHealth();
  });

  it('serves a healthy result from cache — no second bd spawn (lo-6k1h)', async () => {
    mockExecFileResolves('lo');
    await bdHealthCheck();
    const spawned = mockExecFile.mock.calls.length;
    const again = await bdHealthCheck();
    expect(again.initialized).toBe(true);
    expect(mockExecFile.mock.calls.length).toBe(spawned);
  });

  it('returns available+initialized when bd works and prefix is set', async () => {
    mockExecFileResolves('lo');
    const result = await bdHealthCheck();
    expect(result.available).toBe(true);
    expect(result.initialized).toBe(true);
  });

  it('returns not available when bd binary is missing', async () => {
    mockExecFileRejects('command not found');
    const result = await bdHealthCheck();
    expect(result.available).toBe(false);
    expect(result.initialized).toBe(false);
  });

  it('returns available but not initialized when prefix is not set', async () => {
    let callCount = 0;
    mockExecFile.mockImplementation(
      (_cmd: unknown, _args: unknown, _opts: unknown, callback?: unknown) => {
        callCount++;
        if (typeof callback === 'function') {
          if (callCount === 1) {
            // bd --version succeeds
            (callback as (err: null, result: { stdout: string; stderr: string }) => void)(null, {
              stdout: 'bd version 1.0.0',
              stderr: '',
            });
          } else {
            // bd config get issue_prefix returns "not set"
            (callback as (err: null, result: { stdout: string; stderr: string }) => void)(null, {
              stdout: 'issue_prefix (not set)',
              stderr: '',
            });
          }
        }
        return { pid: 1234 } as ReturnType<typeof execFile>;
      },
    );
    const result = await bdHealthCheck();
    expect(result.available).toBe(true);
    expect(result.initialized).toBe(false);
    expect(result.message).toContain('issue_prefix');
  });
});

describe('isRelatedBlocksParentError (lo-belz)', () => {
  it("matches bd's refusal to add parent-child over an existing related link", async () => {
    const { isRelatedBlocksParentError } = await import('../src/services/bd-cli.js');
    expect(
      isRelatedBlocksParentError(
        'Error adding parent dependency: dependency t-x-awg -> t-x-gao already exists with type "related" (requested "parent-child"); remove it first with \'bd dep remove\' then re-add',
      ),
    ).toBe(true);
    expect(isRelatedBlocksParentError('issue not found: lo-zzz')).toBe(false);
  });
});
