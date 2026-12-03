import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { TEST_WORKSPACE } from '../helpers/test-workspace';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';

/**
 * lo-imft: when the user runs `loupe` in a directory, the dashboard should
 * open with that directory's beads workspace pre-selected — not whichever
 * workspace happened to be persisted from a previous session.
 *
 * The cwd override itself (LOUPE_OPEN_CWD=1, `loupe start`) is covered by lo-ffsn,
 * which starts its own servers. Since lo-od5g the e2e harness no longer opens the
 * repo root at all: start-dev.sh builds the suite's own `loupe` workspace and makes
 * it the active one, so this checks that the test server starts on THAT workspace
 * (not whichever workspace was last viewed), persisted and registered.
 */

const PROJECT_ROOT = TEST_WORKSPACE;

test.describe('lo-imft: cwd workspace auto-selected on server startup', () => {
  test('GET /api/workspace returns the project where the server was started', async ({
    request,
  }) => {
    const resp = await request.get('/api/workspace');
    expect(resp.ok()).toBe(true);
    const data = await resp.json();
    expect(data.root, 'active workspace root should match the server cwd').toBe(PROJECT_ROOT);
  });

  test('persisted active-workspace.json reflects the cwd-detected workspace', async () => {
    // The test server's global state lives in LOUPE_HOME (lo-zy1r).
    const persistedFile = join(
      process.env.LOUPE_HOME || join(homedir(), '.loupe'),
      'active-workspace.json',
    );
    expect(
      existsSync(persistedFile),
      `~/.loupe/active-workspace.json should exist after startup`,
    ).toBe(true);

    const parsed = JSON.parse(readFileSync(persistedFile, 'utf-8')) as { path: string };
    expect(parsed.path, 'persisted path should match the server cwd').toBe(PROJECT_ROOT);
  });

  test('the cwd workspace is registered in the global workspaces list', async ({ request }) => {
    const resp = await request.get('/api/workspace/list');
    expect(resp.ok()).toBe(true);
    const data = await resp.json();
    const workspaces = data.workspaces as Array<{ path: string; active: boolean }>;
    const cwdWs = workspaces.find((w) => w.path === PROJECT_ROOT);
    expect(cwdWs, 'cwd workspace should be in the registered list').toBeDefined();
    expect(cwdWs!.active, 'cwd workspace should be flagged active').toBe(true);
  });
});
