import { test, expect } from '../fixtures';

/**
 * lo-97hg — "Ready work" was unexplained; confirm its clarifying tooltip.
 * (The old By Status/By Epic GROUPING toggle this also covered was removed in
 * lo-xwj0 — grouping is now driven by the sort dimension, so that test is gone.)
 */
test.describe('Ready work tooltip [lo-97hg]', () => {
  test('Ready work filter has an explanatory tooltip', async ({ page }) => {
    // Stage 1c (lo-aowh) dropped IssueFilterBar from the Table; the Ready-work
    // filter (and its tooltip) now lives on the Kanban panel. (lo-cwvm)
    await page.goto('/');
    await page.getByTestId('panel-toggle-board').click();
    await expect(page.getByTestId('kanban-filter-bar')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('filter-ready')).toHaveAttribute('title', /unblocked|bd ready/i);
  });
});
