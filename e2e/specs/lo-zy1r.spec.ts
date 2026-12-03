import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-zy1r — every e2e server used to read/write the user's real ~/.loupe
 * (active workspace, registry, display names), so a test's workspace switch or
 * registration leaked into the live app (e.g. /tmp/loupe-e2e-setup-test landed
 * in the user's workspace list). The test server now runs with LOUPE_HOME = a
 * per-run temp dir seeded from a COPY of ~/.loupe.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const REAL_HOME = join(homedir(), '.loupe');
const FILES = ['active-workspace.json', 'workspaces.json', 'workspace-metadata.json'];
const SENTINEL = `lo-zy1r-sentinel-${Date.now()}`;

function snapshot(dir: string): Record<string, string | null> {
  return Object.fromEntries(
    FILES.map((f) => {
      const p = join(dir, f);
      return [f, existsSync(p) ? readFileSync(p, 'utf-8') : null];
    }),
  );
}

const realBefore = snapshot(REAL_HOME);

test.describe('E2E servers keep Loupe global state out of ~/.loupe [lo-zy1r]', () => {
  test.afterAll(() => {
    // Backstop: if isolation ever regresses, put the user's files back exactly.
    const now = snapshot(REAL_HOME);
    for (const f of FILES) {
      if (realBefore[f] !== null && now[f] !== realBefore[f]) {
        writeFileSync(join(REAL_HOME, f), realBefore[f] as string, 'utf-8');
      }
    }
  });

  test('LOUPE_HOME is a seeded temp dir, and server startup did not write ~/.loupe', () => {
    const home = process.env.LOUPE_HOME ?? '';
    expect(home).toMatch(/loupe-e2e-home-\d+$/);
    expect(home).not.toBe(REAL_HOME);
    // Seeded from a copy: the registry exists in the temp home.
    expect(existsSync(join(home, 'workspaces.json'))).toBe(true);
    // start-dev.sh creates LOUPE_HOME BEFORE the server starts, so any startup
    // write to the real files would be newer than it.
    const seededAt = statSync(home).mtimeMs;
    for (const f of FILES) {
      const p = join(REAL_HOME, f);
      if (existsSync(p)) expect(statSync(p).mtimeMs, f).toBeLessThan(seededAt);
    }
  });

  test('switch + rename write to LOUPE_HOME; ~/.loupe stays byte-identical; UI reflects it', async ({
    page,
    request,
  }) => {
    const home = process.env.LOUPE_HOME as string;

    const sw = await request.post('/api/workspace/switch', { data: { path: WORKSPACE_ROOT } });
    expect(sw.ok()).toBe(true);
    const upd = await request.put('/api/workspace/update', {
      data: { path: WORKSPACE_ROOT, displayName: SENTINEL },
    });
    expect(upd.ok()).toBe(true);

    // The writes landed in the temp home...
    expect(readFileSync(join(home, 'workspace-metadata.json'), 'utf-8')).toContain(SENTINEL);
    expect(JSON.parse(readFileSync(join(home, 'active-workspace.json'), 'utf-8')).path).toBe(
      WORKSPACE_ROOT,
    );
    // ...and not in the user's real ~/.loupe.
    expect(snapshot(REAL_HOME)).toEqual(realBefore);

    // The app reads its state from the isolated home: the sentinel name shows
    // in the workspace switcher.
    await page.goto('/');
    await page.getByTestId('active-workspace').click();
    await expect(page.getByTestId('workspace-list')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('workspace-list')).toContainText(SENTINEL, { timeout: 15_000 });
  });
});
