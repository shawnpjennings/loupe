import { test, expect } from '../fixtures';

/**
 * lo-ngrq — useBeadsSDK must keep the last-known-good list when a later fetch
 * fails, instead of blanking to []. We MOCK /api/issues/all (so the test doesn't
 * depend on the real, occasionally-flaky fetch): first serve rows, then flip to
 * aborting, trigger a refetch, and assert the rows remain (pre-fix they vanished).
 */
const FAKE_ISSUES = [
  { id: 'lo-mock1', title: 'Mock bead one', status: 'open', priority: 1, type: 'task', labels: [] },
  { id: 'lo-mock2', title: 'Mock bead two', status: 'open', priority: 2, type: 'bug', labels: [] },
  {
    id: 'lo-mock3',
    title: 'Mock bead three',
    status: 'open',
    priority: 2,
    type: 'task',
    labels: [],
  },
];

test.describe('useBeadsSDK keeps data on transient fetch error [lo-ngrq]', () => {
  test('the list stays populated when a refetch fails', async ({ page }) => {
    let failMode = false;
    await page.route('**/api/issues/all', (route) => {
      if (failMode) return route.abort();
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ issues: FAKE_ISSUES }),
      });
    });

    await page.goto('/list');
    await expect(page.getByTestId('list-table')).toBeVisible({ timeout: 15000 });

    const rows = page.locator('[data-testid^="list-row-"]');
    await expect.poll(() => rows.count(), { timeout: 15000 }).toBe(FAKE_ISSUES.length);

    // Now every /all fetch aborts; trigger a refetch that will fail.
    failMode = true;
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('loupe:issues-changed')));

    // The failed fetch must NOT blank the list — rows persist across poll cycles.
    await page.waitForTimeout(2500);
    expect(await rows.count()).toBe(FAKE_ISSUES.length);

    // Recovery: serving data again repopulates on the next refetch.
    failMode = false;
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('loupe:issues-changed')));
    await expect.poll(() => rows.count(), { timeout: 10000 }).toBe(FAKE_ISSUES.length);

    await page.unroute('**/api/issues/all');
  });
});
