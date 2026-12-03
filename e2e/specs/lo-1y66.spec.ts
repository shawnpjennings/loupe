import { test, expect } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { ensureLoupeWorkspace } from '../helpers/ensure-loupe-workspace';
import {
  SETUP_TEST_DIR,
  doltServersUnder,
  listDoltSqlServers,
  teardownSetupTestWorkspace,
} from '../helpers/setup-test-dolt';

/**
 * lo-1y66 — every run of the setup-wizard spec left one `dolt sql-server`
 * (cwd /tmp/loupe-e2e-setup-test/.beads/dolt) behind; 13 had piled up on
 * :3308-3320. The setup-wizard spec now stops it in afterAll, which also runs
 * when a test fails. Runs after 10-setup-wizard in a full suite (file order),
 * so the first test checks that spec's teardown directly.
 */
// Set by the deliberately failing test once its server is up, so the final
// check can't pass vacuously (e.g. if setup itself had failed).
let failedTestStartedServer = false;
const API = `http://127.0.0.1:${Number(process.env.PORT || 3002)}`;

async function runSetup(request: APIRequestContext): Promise<void> {
  await teardownSetupTestWorkspace();
  mkdirSync(SETUP_TEST_DIR, { recursive: true });
  const res = await request.post(`${API}/api/workspace/setup`, {
    data: { path: SETUP_TEST_DIR, prefix: 'e2e-' },
    timeout: 60_000,
  });
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { success: boolean }).success).toBe(true);
}

test.describe('lo-1y66: setup-test Dolt servers are stopped on teardown', () => {
  test.describe.configure({ timeout: 120_000 });

  test.afterAll(async () => {
    await ensureLoupeWorkspace().catch(() => undefined);
    await teardownSetupTestWorkspace();
  });

  test('no dolt sql-server is left running under the setup-test dir', () => {
    expect(doltServersUnder()).toEqual([]);
  });

  test('setup starts one Dolt server there; teardown stops it and only it', async ({ request }) => {
    const others = listDoltSqlServers().filter((p) => !p.cwd.startsWith(SETUP_TEST_DIR));
    try {
      await runSetup(request);
      // The setup really started a server for the temp workspace — otherwise
      // the "none left" check below proves nothing.
      expect(doltServersUnder().length).toBeGreaterThanOrEqual(1);
    } finally {
      await ensureLoupeWorkspace();
      await teardownSetupTestWorkspace();
    }
    expect(doltServersUnder()).toEqual([]);
    // Every other dolt server (Loupe's real :3307 one included) is untouched.
    const alive = new Set(listDoltSqlServers().map((p) => p.pid));
    for (const p of others) expect(alive.has(p.pid), `${p.pid} ${p.cwd}`).toBe(true);
  });

  test.describe('when a setup test fails after the server started', () => {
    test.afterAll(async () => {
      await ensureLoupeWorkspace().catch(() => undefined);
      await teardownSetupTestWorkspace();
    });

    test('simulated failure (expected to fail)', async ({ request }) => {
      test.fail(true, 'deliberate: proves afterAll teardown runs on failure');
      await runSetup(request);
      expect(doltServersUnder().length).toBeGreaterThanOrEqual(1);
      failedTestStartedServer = true;
      throw new Error('lo-1y66: simulated failure after the Dolt server started');
    });
  });

  test('…and the failed test\'s afterAll still stopped the server', () => {
    expect(failedTestStartedServer).toBe(true);
    expect(doltServersUnder()).toEqual([]);
  });
});
