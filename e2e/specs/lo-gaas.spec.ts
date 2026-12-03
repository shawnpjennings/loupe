import { test, expect } from '../fixtures';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { bdDeleteByExactTitles } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

const execFileAsync = promisify(execFile);

/**
 * lo-gaas — the issues cache was stale-while-revalidate with no upper bound, so
 * the first read after the app sat idle served a snapshot of any age: beads
 * deleted outside this server (bd CLI, agents) reappeared as ghosts in the
 * Mission view. Snapshots older than MAX_STALE_MS (2 min) are now refreshed
 * before serving (bounded by a 5s timeout).
 *
 * Scenario: create a bead through the server (it enters the cache), delete it
 * out-of-band with the bd CLI, make NO requests for > 2 min, then load the
 * Mission view — the bead must not be there.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const API = `http://127.0.0.1:${process.env.PORT || 3002}`;
const MAX_STALE_MS = 2 * 60_000;
const title = `lo-gaas ghost probe ${Date.now()}`;

test.afterAll(async () => {
  await bdDeleteByExactTitles([title], WORKSPACE_ROOT);
});

test('a bead deleted outside the server is gone from Mission after the cache bound [lo-gaas]', async ({
  page,
  request,
}) => {
  test.setTimeout(MAX_STALE_MS + 120_000);

  const created = await request.post(`${API}/api/issues`, {
    data: { title, type: 'task', priority: 4 },
  });
  expect(created.ok()).toBe(true);
  const { id } = (await created.json()) as { id: string };

  // The create invalidated + refreshed the cache; confirm the bead is in it.
  await expect
    .poll(
      async () => {
        const r = await request.get(`${API}/api/issues/all`);
        const body = (await r.json()) as { issues: Array<{ id: string }> };
        return body.issues.some((i) => i.id === id);
      },
      { timeout: 30_000 },
    )
    .toBe(true);

  // Out-of-band delete — exactly what an agent or the bd CLI does.
  await execFileAsync('bd', ['delete', id, '--force'], { cwd: WORKSPACE_ROOT, timeout: 30_000 });

  // Idle: no requests to this server, so the snapshot just ages.
  await page.waitForTimeout(MAX_STALE_MS + 5_000);

  // The FIRST read after idle is the one that used to serve the ghost (the
  // client refetches seconds later, so a retrying UI assertion would wait the
  // ghost out and pass on the old code). Assert on that first response directly.
  const first = await request.get(`${API}/api/workspace/mission-control`);
  expect(first.ok()).toBe(true);
  expect(JSON.stringify(await first.json())).not.toContain(`"${id}"`);

  // And the user-facing view, checked once at first render (no auto-retry).
  await page.goto('/view/mission');
  await expect(page.locator('[data-testid^="mission-bead-"]').first()).toBeVisible({
    timeout: 30_000,
  });
  expect(await page.getByTestId(`mission-bead-${id}`).count()).toBe(0);
});
