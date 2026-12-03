import { test, expect } from '../fixtures';

/**
 * lo-cwvm — Stage 1c (lo-aowh) dropped IssueFilterBar from the Table (/list),
 * so the old lo-97hg test that navigated to /list expecting `list-filter-bar` +
 * `filter-ready` was stale. The Ready-work filter (and its tooltip) now renders
 * only on the Kanban panel. This pins the filter bar to its live location and
 * guards against a spec navigating to /list for it again.
 */
test.describe('Ready-work filter lives on Kanban, not /list [lo-cwvm]', () => {
  test('the Table (/list) does not render the IssueFilterBar', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
    await page.goto('/list');
    await expect(page.getByTestId('list-view')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('list-filter-bar')).toHaveCount(0);
    await expect(page.getByTestId('filter-ready')).toHaveCount(0);
  });

  test('the Ready-work filter + tooltip render on the Kanban panel', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('panel-toggle-board').click();
    await expect(page.getByTestId('kanban-filter-bar')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('filter-ready')).toHaveAttribute('title', /unblocked|bd ready/i);
  });
});
