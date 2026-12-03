import { test, expect } from '../fixtures';
import { resetShellStorage } from '../helpers/reset-shell-storage';

/**
 * lo-up08 — the palette entry that opens the Table read "Go to List". Fixed
 * during lo-41lp (views model): it reads "Go to Table" and opens the Table
 * view; "list" and "lens" stay as search keywords.
 */
test.describe('lo-up08 — palette "Go to Table" matches what it opens', () => {
  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
    await expect(page.getByTestId('view-nav-group')).toBeVisible({ timeout: 20_000 });
  });

  for (const query of ['table', 'list', 'lens']) {
    test(`searching "${query}" finds Go to Table`, async ({ page }) => {
      await page.keyboard.press('Control+k');
      await page.getByTestId('command-palette-input').fill(query);
      await expect(page.getByTestId('command-palette-item-go-to-list')).toHaveText(/Go to Table/);
    });
  }

  test('Go to Table opens the Table view', async ({ page }) => {
    await page.keyboard.press('Control+k');
    await page.getByTestId('command-palette-item-go-to-list').click();
    await expect(page).toHaveURL(/\/list$/);
    await expect(page.locator('[data-panel-id="table"]')).toBeVisible();
    await expect(page.getByTestId('nav-table')).toHaveAttribute('aria-pressed', 'true');
  });
});
