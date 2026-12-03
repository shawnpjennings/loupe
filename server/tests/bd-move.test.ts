import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * lo-mu73 — bd 1.0.3 has no `bd move`, so every UI move failed with 500.
 * bdMove now copies the bead into the target workspace and closes the source
 * with "Moved to <new id>". These tests pin the bd commands it runs.
 */

vi.mock('node:child_process', () => ({ execFile: vi.fn(), execFileSync: vi.fn() }));
vi.mock('../src/services/beads-init-guard.js', () => ({
  hasBeadsDatabase: vi.fn(() => true),
}));

import { execFile } from 'node:child_process';
import { hasBeadsDatabase } from '../src/services/beads-init-guard.js';
import { bdMove, MoveTargetNotFoundError } from '../src/services/bd-cli.js';

const SRC = '/tmp/src-ws';
const DST = '/tmp/dst-ws';
type Call = { args: string[]; cwd?: string };
let calls: Call[] = [];
let failClose = false;

const SOURCE_BEAD = {
  id: 'lo-abc',
  title: 'Move me',
  description: 'Body text',
  status: 'open',
  priority: 2,
  issue_type: 'bug',
  labels: ['ui', 'p-check'],
  acceptance_criteria: '- [ ] works',
  design: 'Design notes',
  notes: 'Earlier note',
};

beforeEach(() => {
  process.env.BD_BIN = '/bin/sh'; // any existing executable; execFile itself is mocked
  calls = [];
  failClose = false;
  vi.mocked(hasBeadsDatabase).mockReturnValue(true);
  vi.mocked(execFile).mockImplementation(((
    _bin: string,
    args: string[],
    opts: { cwd?: string },
    cb: (err: Error | null, res?: { stdout: string; stderr: string }) => void,
  ) => {
    calls.push({ args, cwd: opts?.cwd });
    if (args[0] === 'show') cb(null, { stdout: JSON.stringify([SOURCE_BEAD]), stderr: '' });
    else if (args[0] === 'create') cb(null, { stdout: '✓ Created issue: dst-xyz', stderr: '' });
    else if (args[0] === 'close' && failClose)
      cb(Object.assign(new Error('close failed'), { stderr: 'Error: locked' }));
    else cb(null, { stdout: 'ok', stderr: '' });
    return {} as ReturnType<typeof execFile>;
  }) as unknown as typeof execFile);
});

function argValue(args: string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

describe('bdMove [lo-mu73]', () => {
  it('copies the bead into the target, then closes the source with "Moved to <new id>"', async () => {
    const newId = await bdMove('lo-abc', SRC, DST);
    expect(newId).toBe('dst-xyz');

    expect(calls.map((c) => [c.args[0], c.cwd])).toEqual([
      ['show', SRC],
      ['create', DST],
      ['close', SRC],
    ]);
    const create = calls[1].args;
    expect(create[1]).toBe('Move me');
    expect(argValue(create, '--type')).toBe('bug');
    expect(argValue(create, '--priority')).toBe('2');
    expect(argValue(create, '--description')).toBe('Body text');
    expect(argValue(create, '--acceptance')).toBe('- [ ] works');
    expect(argValue(create, '--design')).toBe('Design notes');
    expect(argValue(create, '--notes')).toBe('Earlier note\n\n(Moved from lo-abc)');
    expect(create.filter((a, i) => create[i - 1] === '--label')).toEqual(['ui', 'p-check']);
    expect(calls[2].args).toEqual(['close', 'lo-abc', '--reason', 'Moved to dst-xyz']);
  });

  it('never calls `bd move` (bd 1.0.3 has none)', async () => {
    await bdMove('lo-abc', SRC, DST);
    expect(calls.some((c) => c.args[0] === 'move')).toBe(false);
  });

  it('deletes the copy if closing the source fails, so the bead is never in both places', async () => {
    failClose = true;
    await expect(bdMove('lo-abc', SRC, DST)).rejects.toThrow();
    const del = calls.find((c) => c.args[0] === 'delete');
    expect(del).toEqual({ args: ['delete', 'dst-xyz', '--force'], cwd: DST });
  });

  it('a target that is not a beads workspace throws MoveTargetNotFoundError and writes nothing', async () => {
    vi.mocked(hasBeadsDatabase).mockReturnValue(false);
    await expect(bdMove('lo-abc', SRC, '/tmp/not-a-workspace')).rejects.toBeInstanceOf(
      MoveTargetNotFoundError,
    );
    expect(calls).toEqual([]);
  });
});
