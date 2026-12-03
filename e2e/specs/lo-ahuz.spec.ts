import { test, expect } from '../fixtures';

test.describe('lo-ahuz: Screenshot strip clears on new bead / workspace switch', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('screenshot strip is empty on fresh page load', async ({ page }) => {
    await expect(page.getByTestId('screenshot-strip')).not.toBeVisible();
  });

  test('Cancel button clears screenshot strip after upload', async ({ page }) => {
    // Upload a screenshot
    const uploadBtn = page.getByTestId('upload-screenshot-canvas');
    const [fileChooser] = await Promise.all([page.waitForEvent('filechooser'), uploadBtn.click()]);
    await fileChooser.setFiles('test-screenshot.png');

    // Wait for the slot to appear
    const strip = page.getByTestId('screenshot-strip');
    await expect(strip.locator('button[data-testid^="screenshot-thumb-"]')).toHaveCount(1, {
      timeout: 5000,
    });

    // Click Cancel (New Issue handler)
    await page.getByTestId('cancel-bead').click();

    // Screenshot strip should now be empty
    await expect(strip.locator('button[data-testid^="screenshot-thumb-"]')).toHaveCount(0);
  });

  test('Reset button clears screenshot strip', async ({ page }) => {
    // Upload a screenshot
    const uploadBtn = page.getByTestId('upload-screenshot-canvas');
    const [fileChooser] = await Promise.all([page.waitForEvent('filechooser'), uploadBtn.click()]);
    await fileChooser.setFiles('test-screenshot.png');

    // Wait for the slot to appear
    const strip = page.getByTestId('screenshot-strip');
    await expect(strip.locator('button[data-testid^="screenshot-thumb-"]')).toHaveCount(1, {
      timeout: 5000,
    });

    // Click Reset (not the panel-layout ↺ control)
    await page.getByTestId('reset-btn').click();
    // If there's a confirmation dialog, confirm it
    const confirmBtn = page.getByRole('button', { name: /Discard|Confirm|Yes/i });
    if (await confirmBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
      await confirmBtn.click();
    }

    // Screenshot strip should be empty
    await expect(strip.locator('button[data-testid^="screenshot-thumb-"]')).toHaveCount(0);
  });
});
