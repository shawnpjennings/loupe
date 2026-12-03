import { test, expect } from '../fixtures';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { waitForBeadRow, LIST_VISIBLE_TIMEOUT } from '../helpers/wait-for-bead';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-w086 — e2e/specs/lo-awi.spec.ts:41 failed deterministically at
 * wait-for-bead.ts: `recent-issues` was "not visible" within 10s.
 *
 * The list was never missing — the failure-time snapshot showed it fully
 * populated. It was simply slower than the budget, and critically that first
 * wait sits OUTSIDE the helper's retry loop, so a slow first paint failed the
 * whole helper with no retry at all. Measured 2026-08-06: /api/issues/all is
 * 1.3–1.7s for ~263KB over ~299 beads, requested more than once per load.
 *
 * Guarded here: the first-paint budget must stay above the measured latency,
 * the in-retry budget must stay SMALL (raising it to 30s starved the retry loop
 * and timed out lo-hhm1), and the cold-load path the bug hit must work.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

const createdBeadIds: string[] = [];

test.describe('Bead-list first paint has a budget matched to real latency [lo-w086]', () => {
  test.describe.configure({ timeout: 120_000 });

  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  test('the first-paint budget stays above measured list latency', () => {
    // Guards against quietly re-tightening this back toward 10s. If list
    // latency is ever actually fixed (lo-6fx0), lower it deliberately and
    // update this assertion — do not let it drift down by accident.
    expect(LIST_VISIBLE_TIMEOUT).toBeGreaterThanOrEqual(20_000);
  });

  test('a freshly created bead is found from a cold load (the path that failed)', async ({
    page,
  }) => {
    const resp = await fetch(`${BASE_URL}/api/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: `lo-w086 cold load ${Date.now()}`,
        type: 'bug',
        priority: 4,
        description: 'lo-w086 spec bead',
      }),
    });
    const body = await resp.json();
    const beadId = body.id as string;
    expect(beadId).toMatch(/^lo-\w+$/);
    createdBeadIds.push(beadId);

    await page.goto('/');
    // The exact helper call that used to throw before it ever retried.
    await waitForBeadRow(page, beadId);

    await expect(page.getByTestId('recent-issues')).toBeVisible();
    await expect(page.getByTestId(`issue-${beadId}`)).toBeVisible();
  });
});
