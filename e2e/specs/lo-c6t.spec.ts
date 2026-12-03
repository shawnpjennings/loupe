import { test, expect } from '../fixtures';
import { pasteColoredImage } from '../helpers/paste-image';
import { resetShellStorage } from '../helpers/reset-shell-storage';

test.describe('Screenshot actions and visuals [lo-c6t]', () => {
  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
    await page.getByTestId('canvas-panel').waitFor({ state: 'visible', timeout: 15_000 });
  });

  test('screenshot strip hidden until a screenshot is added', async ({ page }) => {
    await expect(page.getByTestId('empty-state')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('screenshot-strip')).not.toBeVisible();
  });

  test('pasting creates thumbnail in strip with remove control', async ({ page }) => {
    await expect(page.getByTestId('empty-state')).toBeVisible({ timeout: 10_000 });

    await pasteColoredImage(page, '#ef4444');

    await expect(page.getByTestId('screenshot-strip')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('screenshot-thumb-0')).toBeVisible();
    await expect(page.getByTestId('screenshot-remove-0')).toBeVisible();
    await expect(page.getByTestId('screenshot-add')).toBeVisible();
  });

  test('multiple screenshots show multiple thumbnails and can switch', async ({ page }) => {
    await expect(page.getByTestId('empty-state')).toBeVisible({ timeout: 10_000 });

    await pasteColoredImage(page, '#ef4444');
    await expect(page.getByTestId('screenshot-thumb-0')).toBeVisible({ timeout: 5000 });

    await pasteColoredImage(page, '#3b82f6');
    await expect(page.getByTestId('screenshot-thumb-1')).toBeVisible({ timeout: 5000 });

    await page.getByTestId('screenshot-thumb-0').click();
    await page.getByTestId('screenshot-remove-0').click();

    await expect(page.getByTestId('screenshot-thumb-0')).toBeVisible();
    await expect(page.getByTestId('screenshot-thumb-1')).not.toBeVisible();
  });
});
