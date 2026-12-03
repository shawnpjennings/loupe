import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

/**
 * Setup wizard — when it runs `bd init` (lo-1p6v).
 *
 * It used to probe with `bd list` and treat exit 0 as "already initialized".
 * On bd 1.0.3 `bd list` (and `bd config set`) in a folder with no bd config
 * exit 0 and create .beads/embeddeddolt, so `bd init` was skipped and the
 * workspace had no issue_prefix. The signal is now metadata.json's
 * dolt_database (written by bd init), and no bd command runs before init.
 *
 * This replaces setup-wizard-maxbuffer.test.ts (lo-uxss): that guarded the
 * `bd list` probe's maxBuffer; the probe no longer exists, which the last test
 * here pins.
 *
 * Real temp folders; dolt-manager and execFile are mocked. The mocked
 * `bd init` writes metadata.json the way bd does (unless told not to).
 */

vi.mock('node:child_process', () => ({ execFile: vi.fn() }));
vi.mock('../src/services/dolt-manager.js', () => ({
  isDoltInitialized: () => true,
  isDoltDirEmpty: () => false,
  initDolt: vi.fn(),
  startDoltServer: vi.fn(async () => ({
    success: true,
    port: 3399,
    message: 'started',
    started: true,
  })),
  isPortInUse: vi.fn(async () => false),
  getManagedPort: () => 3399,
}));
vi.mock('../src/services/bd-cli.js', () => ({ findBdBinary: () => '/usr/bin/bd' }));

import { execFile } from 'node:child_process';
import { runSetupWizard } from '../src/services/setup-wizard.js';

const mockExecFile = vi.mocked(execFile);
type Call = { args: string[]; cwd: string };
let calls: Call[] = [];
let initWritesMetadata = true;

function installBdMock(): void {
  calls = [];
  mockExecFile.mockImplementation(
    (_cmd: unknown, args: unknown, opts: unknown, callback?: unknown) => {
      const argList = (args as string[]) ?? [];
      const cwd = ((opts ?? {}) as { cwd?: string }).cwd ?? '';
      calls.push({ args: argList, cwd });
      if (argList[0] === 'init' && initWritesMetadata) {
        mkdirSync(join(cwd, '.beads'), { recursive: true });
        writeFileSync(
          join(cwd, '.beads', 'metadata.json'),
          JSON.stringify({ dolt_mode: 'server', dolt_database: 'proj' }),
        );
      }
      const cb = callback as
        | ((err: Error | null, result?: { stdout: string; stderr: string }) => void)
        | undefined;
      if (typeof cb === 'function') cb(null, { stdout: 'ok', stderr: '' });
      return { pid: 1234 } as ReturnType<typeof execFile>;
    },
  );
}

describe('runSetupWizard — bd init decision [lo-1p6v]', () => {
  let dir: string;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.BD_BIN;
    initWritesMetadata = true;
    installBdMock();
    dir = mkdtempSync(join(tmpdir(), 'lo-1p6v-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('a fresh folder gets bd init --server on the wizard port, and no bd command runs before it', async () => {
    const result = await runSetupWizard(dir, 'proj-');

    expect(result.success).toBe(true);
    expect(calls[0]?.args.slice(0, 3)).toEqual(['init', '--prefix', 'proj-']);
    expect(calls[0]?.args).toEqual(expect.arrayContaining(['--server', '--server-port', '3399']));
    // Never install bd's agent integration / git hooks into the user's repo (lo-d21t).
    expect(calls[0]?.args).toEqual(expect.arrayContaining(['--skip-agents', '--skip-hooks']));
    expect(result.steps.find((s) => s.step === 'init_bd')?.skipped).toBeFalsy();
  });

  it('an initialized workspace (metadata names a dolt_database) is not re-initialized', async () => {
    mkdirSync(join(dir, '.beads'), { recursive: true });
    writeFileSync(
      join(dir, '.beads', 'metadata.json'),
      JSON.stringify({ dolt_mode: 'server', dolt_database: 'beads_x' }),
    );
    const result = await runSetupWizard(dir, 'x-');

    expect(result.success).toBe(true);
    expect(calls.some((c) => c.args[0] === 'init')).toBe(false);
    expect(result.steps.find((s) => s.step === 'init_bd')?.skipped).toBe(true);
    expect(calls.some((c) => c.args.join(' ') === 'config set dolt.port 3399')).toBe(true);
  });

  it('port-only metadata.json (written before bd init) does not count as initialized', async () => {
    mkdirSync(join(dir, '.beads'), { recursive: true });
    writeFileSync(join(dir, '.beads', 'metadata.json'), JSON.stringify({ dolt_server_port: 3399 }));
    const result = await runSetupWizard(dir, 'p-');

    expect(result.success).toBe(true);
    expect(calls.some((c) => c.args[0] === 'init')).toBe(true);
  });

  it('reports failure, not "ready", when bd init leaves no database', async () => {
    initWritesMetadata = false;
    const result = await runSetupWizard(dir, 'proj-');

    expect(result.success).toBe(false);
    expect(result.message).toContain('bd init');
  });

  it('refuses to init over an existing database that bd has no config for (lo-bk26)', async () => {
    mkdirSync(join(dir, '.beads', 'embeddeddolt'), { recursive: true });
    const result = await runSetupWizard(dir, 'proj-');

    expect(result.success).toBe(false);
    expect(calls.some((c) => c.args[0] === 'init')).toBe(false);
    expect(calls.some((c) => c.args.includes('--force'))).toBe(false);
  });

  it('never runs bd list (the old probe; also what lo-uxss guarded)', async () => {
    await runSetupWizard(dir, 'proj-');
    expect(calls.some((c) => c.args[0] === 'list')).toBe(false);
  });
});

describe('runSetupWizard — a workspace bd already set up in embedded mode [lo-zu9f]', () => {
  let dir: string;
  beforeEach(() => {
    vi.clearAllMocks();
    installBdMock();
    dir = mkdtempSync(join(tmpdir(), 'lo-zu9f-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('reports success without running dolt or bd', async () => {
    mkdirSync(join(dir, '.beads', 'embeddeddolt'), { recursive: true });
    writeFileSync(
      join(dir, '.beads', 'metadata.json'),
      JSON.stringify({ dolt_mode: 'embedded', dolt_database: 'proj' }),
    );
    const result = await runSetupWizard(dir, 'proj-');
    expect(result.success).toBe(true);
    expect(result.message).toMatch(/already set up/i);
    expect(calls).toEqual([]);
  });
});
