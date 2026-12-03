import { test, expect } from '../fixtures';

/**
 * lo-wjfr: doc links in app footer (moved from left sidebar in 4-panel shell).
 */
test.describe('lo-wjfr: doc links in app footer', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('Loupe README link is visible', async ({ page }) => {
    await expect(page.getByTestId('docs-loupe-readme')).toBeVisible();
  });

  test('BEADS README link is visible', async ({ page }) => {
    await expect(page.getByTestId('docs-beads-readme')).toBeVisible();
  });

  test('both links live in the app footer', async ({ page }) => {
    const footer = page.getByTestId('app-footer');
    await expect(footer.getByTestId('docs-loupe-readme')).toBeVisible();
    await expect(footer.getByTestId('docs-beads-readme')).toBeVisible();
  });
});
