import { test, expect } from '@playwright/test';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * lo-ta3p — run-tests.sh (npm run test:spec / test:e2e) must free only the ports
 * its own run uses (${PORT:-3002}, ${VITE_PORT:-5180}). It used to hard-code
 * `kill-ports 3002 5180 5176`, killing the developer's live stack on every "isolated" run.
 *
 * A child process stands in for the live app on a spare port. run-tests.sh runs
 * with `--list` (no webServer, no tests) on two other spare ports and its own
 * state dir, so it never touches the real lock/log or the real :3002/:5176.
 */
const E2E_DIR = join(__dirname, '..');

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function listening(port: number): boolean {
  const out = spawnSync('ss', ['-tln'], { encoding: 'utf-8' }).stdout;
  return out.includes(`:${port} `);
}

test.describe('lo-ta3p — run-tests.sh frees only its own ports', () => {
  let stateDir = '';
  let liveApp: ChildProcess | null = null;

  test.beforeAll(() => {
    stateDir = mkdtempSync(join(tmpdir(), 'lo-ta3p-'));
  });

  test.afterAll(() => {
    liveApp?.kill('SIGKILL');
    if (stateDir) rmSync(stateDir, { recursive: true, force: true });
  });

  test('an isolated run leaves a listener on another port alive', async () => {
    const [livePort, runPort, runVitePort] = [await freePort(), await freePort(), await freePort()];

    liveApp = spawn(
      process.execPath,
      ['-e', `require('net').createServer().listen(${livePort}, '127.0.0.1')`],
      { stdio: 'ignore' },
    );
    await expect.poll(() => listening(livePort), { timeout: 5_000 }).toBe(true);

    const run = spawnSync('bash', ['scripts/run-tests.sh', '--list', 'specs/lo-ta3p.spec.ts'], {
      cwd: E2E_DIR,
      encoding: 'utf-8',
      timeout: 60_000,
      env: {
        ...process.env,
        PORT: String(runPort),
        VITE_PORT: String(runVitePort),
        E2E_RUN_STATE_DIR: stateDir,
      },
    });
    const output = `${run.stdout}\n${run.stderr}`;

    expect(output).toContain(`Ports free: ${runPort} ${runVitePort}`);
    expect(output).not.toMatch(/Ports free:.*\b(3002|5176)\b/);
    expect(run.status).toBe(0);
    expect(listening(livePort)).toBe(true);
  });
});
