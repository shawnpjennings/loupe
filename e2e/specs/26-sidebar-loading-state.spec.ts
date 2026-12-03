import { test, expect } from '../fixtures';

test.describe('Sidebar loading state [lo-6i4]', () => {
  test('does not flash "No issues yet" before beads load', async ({ page }) => {
    // Navigate to the app
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // The sidebar should be visible
    const sidebar = page.locator('[data-testid="recent-issues"]');
    await expect(sidebar).toBeVisible({ timeout: 10000 });

    // "No issues yet" should NOT appear while loading
    // Check immediately — if loading state works, we should see "Loading..." or issues, never "No issues yet" during the first 2s
    const noIssuesText = sidebar.getByText('No issues yet');
    await expect(noIssuesText).not.toBeVisible({ timeout: 2000 });

    // Wait for at least one issue to appear
    const firstIssue = sidebar.locator('[data-testid^="issue-"]').first();
    await expect(firstIssue).toBeVisible({ timeout: 15000 });
  });

  test('shows "Loading..." text while fetching issues', async ({ page }) => {
    // Block the API so we can observe the loading state
    await page.route('**/api/issues/recent*', async (route) => {
      // Delay the response to ensure loading state is visible
      await new Promise((r) => setTimeout(r, 1000));
      await route.continue();
    });

    // Also block the SSE stream so it doesn't trigger a fetch that resolves quickly
    await page.route('**/api/issues/stream', async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });

    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    const sidebar = page.locator('[data-testid="recent-issues"]');
    await expect(sidebar).toBeVisible({ timeout: 10000 });

    // During loading, we should see "Loading..." not "No issues yet"
    const loadingText = page.getByTestId('issues-loading');
    await expect(loadingText).toBeVisible({ timeout: 3000 });

    // "No issues yet" should not be visible during loading
    const noIssuesText = sidebar.getByText('No issues yet');
    await expect(noIssuesText).not.toBeVisible();
  });
});
