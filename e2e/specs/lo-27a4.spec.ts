import { test, expect } from '../fixtures';
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { tmpdir } from 'node:os';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { altWsPath, setupAltWorkspace, teardownAltWorkspace } from '../helpers/alt-workspace';
import { ALT_WS_ROOT, doltServersUnder, stopDoltServersUnder } from '../helpers/setup-test-dolt';
import { stopTestDoltServers } from '../global-teardown';

/**
 * lo-27a4 — Dolt servers outliving an e2e run. Two causes:
 *  1. the runner freed its ports with kill-ports.sh (SIGKILL), so the test API
 *     server never got SIGTERM and its handler (stopAllDoltServers) never ran.
 *     start-dev.sh now SIGTERMs the API server first, and Playwright stops
 *     start-dev.sh with SIGTERM (gracefulShutdown);
 *  2. found while writing this spec: the Dolt server a temp workspace gets is
 *     started by `bd` itself (auto-start, `-H 127.0.0.1 -P <port>`), not by Loupe,
 *     so no Loupe handler can stop it. The suite's global teardown now stops any
 *     Dolt server still running under the suite's own temp roots.
 *
 * This starts a second, throwaway test stack with start-dev.sh on its own ports,
 * points it at a temp workspace whose Dolt server is stopped (so it gets one),
 * stops the stack the way Playwright now does, runs the global teardown, and
 * checks that no Dolt server is left under the temp root while the repo's own
 * :3307 Dolt and the live :3002 app are untouched.
 */
const E2E = join(__dirname, '..');
const NESTED_API = 3027;
const NESTED_VITE = 5207;
const NESTED_WS_PARENT = `/tmp/loupe-e2e-main-${NESTED_API}`;

function listenerPid(port: number): string {
  try {
    const out = execFileSync('ss', ['-tlnpH', `sport = :${port}`], { encoding: 'utf-8' });
    return (out.match(/pid=(\d+)/) ?? [])[1] ?? '';
  } catch {
    return '';
  }
}

async function waitFor(fn: () => Promise<boolean> | boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

test.describe('A test run leaves no Dolt server behind [lo-27a4]', () => {
  test.describe.configure({ timeout: 240_000 });
  let stack: ChildProcess | null = null;

  test.afterAll(async () => {
    if (stack && stack.exitCode === null) stack.kill('SIGKILL');
    // The nested stack built its own workspace (lo-od5g); stop its Dolt and remove it.
    await stopDoltServersUnder(NESTED_WS_PARENT).catch(() => undefined);
    rmSync(NESTED_WS_PARENT, { recursive: true, force: true });
    execFileSync(
      'bash',
      [join(E2E, 'scripts', 'kill-ports.sh'), String(NESTED_API), String(NESTED_VITE)],
      {
        stdio: 'ignore',
      },
    );
    await teardownAltWorkspace();
  });

  test('stopping start-dev.sh with SIGTERM stops the Dolt server its API server started', async () => {
    test.setTimeout(240_000);
    await setupAltWorkspace({ stopDolt: true });
    expect(doltServersUnder(ALT_WS_ROOT)).toHaveLength(0);

    const repoDoltBefore = listenerPid(3307);
    const liveAppBefore = listenerPid(3002);

    stack = spawn('bash', [join(E2E, 'scripts', 'start-dev.sh')], {
      cwd: E2E,
      env: {
        ...process.env,
        PORT: String(NESTED_API),
        VITE_PORT: String(NESTED_VITE),
        LOUPE_HOME: join(tmpdir(), `loupe-e2e-home-${NESTED_API}`),
      },
      stdio: 'ignore',
    });
    const up = await waitFor(async () => {
      try {
        return (await fetch(`http://127.0.0.1:${NESTED_API}/health`)).ok;
      } catch {
        return false;
      }
    }, 120_000);
    expect(up, 'nested test stack came up').toBe(true);

    // The nested API server starts the temp workspace's Dolt server on switch.
    const sw = await fetch(`http://127.0.0.1:${NESTED_API}/api/workspace/switch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: altWsPath() }),
      signal: AbortSignal.timeout(90_000),
    });
    expect(sw.status).toBe(200);
    expect(await waitFor(() => doltServersUnder(ALT_WS_ROOT).length > 0, 30_000)).toBe(true);

    // Stop the stack the way Playwright's webServer now does (gracefulShutdown: SIGTERM).
    const exited = new Promise<void>((resolve) => stack!.once('exit', () => resolve()));
    stack.kill('SIGTERM');
    await Promise.race([exited, new Promise((r) => setTimeout(r, 30_000))]);
    expect(stack.exitCode !== null || stack.signalCode !== null, 'start-dev.sh exited').toBe(true);

    // The stack stopped on SIGTERM and freed its ports.
    expect(listenerPid(NESTED_API)).toBe('');
    expect(listenerPid(NESTED_VITE)).toBe('');

    // The global teardown stops the Dolt server bd started for the temp workspace.
    // Only the alt root here: the suite's own workspace Dolt must keep running mid-run.
    // Loupe's handler may already have stopped it (when its dolt-manager started it);
    // if bd started it, the teardown does. Either way none may be left.
    await stopTestDoltServers([ALT_WS_ROOT]);
    expect(
      await waitFor(() => doltServersUnder(ALT_WS_ROOT).length === 0, 15_000),
      `Dolt still running under ${ALT_WS_ROOT}: ${JSON.stringify(doltServersUnder(ALT_WS_ROOT))}`,
    ).toBe(true);
    // ...and refuses any directory that isn't the suite's own.
    await expect(stopDoltServersUnder('/home')).rejects.toThrow(/refusing/);

    // Nothing outside the temp dir was touched.
    expect(listenerPid(3307)).toBe(repoDoltBefore);
    expect(listenerPid(3002)).toBe(liveAppBefore);
  });
});
