import { test, expect } from '../fixtures';
import { pasteColoredImage } from '../helpers/paste-image';
import { join } from 'node:path';

/**
 * lo-khg8: add screenshot via empty-state upload or strip "+" while canvas is active.
 */

const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');

async function uploadViaCanvasButton(page: import('@playwright/test').Page) {
  const uploadBtn = page.getByTestId('upload-screenshot-canvas');
  const chooserPromise = page.waitForEvent('filechooser', { timeout: 5_000 });
  await uploadBtn.click();
  const chooser = await chooserPromise;
  await chooser.setFiles(FIXTURE);
}

test.describe('lo-khg8: canvas upload adds screenshot slot', () => {
  test('upload button + file picker adds a screenshot slot', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('empty-state')).toBeVisible({ timeout: 10_000 });

    await uploadViaCanvasButton(page);

    await expect(page.getByTestId('empty-state')).toBeHidden({ timeout: 5_000 });
    await expect(page.locator('canvas').first()).toBeVisible();
    await expect(page.getByTestId('screenshot-thumb-0')).toBeVisible();
  });

  test('strip "+" opens file picker while canvas is active', async ({ page }) => {
    await page.goto('/');
    await pasteColoredImage(page, '#ef4444');
    await expect(page.getByTestId('screenshot-thumb-0')).toBeVisible({ timeout: 5000 });

    const addBtn = page.getByTestId('screenshot-add');
    await expect(addBtn).toBeVisible();
    await expect(page.getByTestId('screenshot-add-input')).toBeAttached();

    const chooserPromise = page.waitForEvent('filechooser', { timeout: 5_000 });
    await addBtn.click();
    const chooser = await chooserPromise;
    await chooser.setFiles(FIXTURE);

    await expect(page.getByTestId('screenshot-thumb-1')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('canvas').first()).toBeVisible();
  });

  test('a second upload adds another slot via paste', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('empty-state')).toBeVisible({ timeout: 10_000 });

    await uploadViaCanvasButton(page);
    await expect(page.locator('canvas').first()).toBeVisible();

    await pasteColoredImage(page, '#3b82f6');

    await expect(page.getByTestId('screenshot-thumb-1')).toBeVisible({ timeout: 5000 });
  });
});
