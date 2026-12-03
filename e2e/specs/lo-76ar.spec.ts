import { test, expect } from '../fixtures';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freePort } from '../helpers/dev-process';

/**
 * lo-76ar — kill-ports.sh only refused 3002/5176. A developer who moved their dev
 * Loupe through .env (PORT / LOUPE_CLIENT_PORT) had no protection, and the script
 * freed whatever held the test ports, whoever owned it. Now it also refuses the
 * .env dev ports, and any listener that isn't a node process run from this repo.
 * Decoys only: this suite itself runs on 3013/5191.
 */
const E2E_DIR = join(__dirname, '..');

function listening(port: number): boolean {
  return spawnSync('ss', ['-tlnH', `sport = :${port}`], { encoding: 'utf-8' }).stdout.trim() !== '';
}

function decoy(port: number, cwd: string): ChildProcess {
  return spawn(
    process.execPath,
    ['-e', `require('net').createServer().listen(${port}, '127.0.0.1')`],
    { cwd, stdio: 'ignore' },
  );
}

function cleanEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of ['LOUPE_PROTECTED_PORTS', 'LOUPE_KILL_PROTECTED', 'KILL_PORTS_DRY_RUN']) {
    delete env[k];
  }
  return { ...env, ...extra };
}

function killPorts(args: string[], env: Record<string, string>) {
  const r = spawnSync('bash', ['scripts/kill-ports.sh', ...args], {
    cwd: E2E_DIR,
    encoding: 'utf-8',
    env: cleanEnv(env),
    timeout: 30_000,
  });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
}

test.describe('kill-ports protects .env dev ports and listeners it does not own [lo-76ar]', () => {
  let dir: string;
  const procs: ChildProcess[] = [];

  test.beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'lo-76ar-'));
  });
  test.afterAll(() => {
    for (const p of procs) p.kill('SIGKILL');
    rmSync(dir, { recursive: true, force: true });
  });

  test('the test runner refuses a port named as LOUPE_CLIENT_PORT in .env; the decoy survives', async () => {
    const port = await freePort();
    // The decoy runs from inside the repo, so only the .env rule can protect it.
    procs.push(decoy(port, E2E_DIR));
    await expect.poll(() => listening(port), { timeout: 5_000 }).toBe(true);
    const envFile = join(dir, 'env-client');
    writeFileSync(envFile, `PORT=3702\nLOUPE_CLIENT_PORT="${port}"\n`);

    const stateDir = mkdtempSync(join(dir, 'state-'));
    const r = spawnSync('bash', ['scripts/run-tests.sh', '--list', 'specs/lo-76ar.spec.ts'], {
      cwd: E2E_DIR,
      encoding: 'utf-8',
      timeout: 60_000,
      env: cleanEnv({
        PORT: '3013',
        VITE_PORT: String(port),
        LOUPE_ENV_FILE: envFile,
        E2E_RUN_STATE_DIR: stateDir,
      }),
    });
    const out = `${r.stdout}\n${r.stderr}`;
    expect(r.status, out).not.toBe(0);
    expect(out).toContain(`REFUSED: port ${port} is a dev port`);
    expect(listening(port)).toBe(true);
  });

  test('PORT from .env is protected too', async () => {
    const envFile = join(dir, 'env-api');
    writeFileSync(envFile, 'export PORT=3702\n');
    const r = killPorts(['3702'], { LOUPE_ENV_FILE: envFile, KILL_PORTS_DRY_RUN: '1' });
    expect(r.status, r.out).toBe(2);
    expect(r.out).toContain('REFUSED: port 3702 is a dev port');
  });

  test('a listener that is not a Loupe process from this repo is left alone', async () => {
    const port = await freePort();
    procs.push(decoy(port, dir));
    await expect.poll(() => listening(port), { timeout: 5_000 }).toBe(true);
    const r = killPorts([String(port)], { LOUPE_ENV_FILE: join(dir, 'none') });
    expect(r.status, r.out).toBe(2);
    expect(r.out).toContain(`REFUSED: port ${port} is held by pid`);
    expect(r.out).toContain("isn't a Loupe test process from this repo");
    expect(listening(port)).toBe(true);
  });

  test('an orphaned node listener from this repo is still freed', async () => {
    const port = await freePort();
    const orphan = decoy(port, E2E_DIR);
    procs.push(orphan);
    await expect.poll(() => listening(port), { timeout: 5_000 }).toBe(true);
    const r = killPorts([String(port)], { LOUPE_ENV_FILE: join(dir, 'none') });
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain(`Ports free: ${port}`);
    expect(listening(port)).toBe(false);
  });

  test('LOUPE_KILL_PROTECTED=1 overrides (dry run)', async () => {
    const envFile = join(dir, 'env-override');
    writeFileSync(envFile, 'LOUPE_CLIENT_PORT=5702\n');
    const r = killPorts(['5702'], {
      LOUPE_ENV_FILE: envFile,
      LOUPE_KILL_PROTECTED: '1',
      KILL_PORTS_DRY_RUN: '1',
    });
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain('Would free: 5702');
  });
});
