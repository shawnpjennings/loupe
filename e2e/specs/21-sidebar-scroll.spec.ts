import { test, expect } from '../fixtures';

test.describe('Sidebar Scroll [lo-jvs]', () => {
  test('sidebar shows beads and list container supports scrolling', async ({ page }) => {
    // The `page` fixture already switches the API to the loupe workspace (which has
    // many beads) before the test runs, so no manual /api/workspace/switch here — a
    // second switch mid-load races the initial render and the sidebar never mounts
    // in time (that was this spec's stale flake, not an app bug).
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // Wait for recent issues section to appear
    const recentIssues = page.getByTestId('recent-issues');
    await expect(recentIssues).toBeVisible({ timeout: 15000 });

    // Force the STATUS grouping so the accordion renders its per-section scroll
    // regions deterministically (the sidebar sort dimension persists across specs).
    await page.getByTestId('bead-sort-name-status').click();

    // Wait for issue cards to appear (poll may need time)
    const issueCards = recentIssues.locator('[data-testid^="issue-"]');

    // Wait for at least one issue to appear, with a reload fallback
    try {
      await expect(issueCards.first()).toBeVisible({ timeout: 20000 });
    } catch {
      await page.reload();
      await page.waitForLoadState('domcontentloaded');
      await expect(recentIssues).toBeVisible({ timeout: 10000 });
      await page.getByTestId('bead-sort-name-status').click();
      await expect(issueCards.first()).toBeVisible({ timeout: 20000 });
    }

    // Count issue cards
    const cardCount = await issueCards.count();
    expect(cardCount).toBeGreaterThan(0);

    // The sidebar list scrolls: in the redesign (lo-xwj0) each expanded accordion
    // section is its own overflow-y-auto region inside the recent-issues container.
    const hasOverflowClass = await recentIssues.evaluate((el) => {
      return el.querySelector('.overflow-y-auto') !== null;
    });
    expect(hasOverflowClass).toBe(true);

    // If any expanded section overflows, verify the container can actually scroll.
    if (cardCount > 10) {
      const isScrollable = await recentIssues.evaluate((el) => {
        const regions = Array.from(el.querySelectorAll('.overflow-y-auto'));
        return regions.some((c) => c.scrollHeight > c.clientHeight);
      });
      expect(isScrollable).toBe(true);
    }
  });
});
