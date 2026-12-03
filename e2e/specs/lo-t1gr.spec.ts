import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { pasteImageFromFile } from '../helpers/paste-image';

const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');

test.describe('Upload Screenshot button on canvas [lo-t1gr]', () => {
  test('upload screenshot button is visible on empty canvas', async ({ page }) => {
    await page.goto('/');

    const emptyState = page.getByTestId('empty-state');
    await expect(emptyState).toBeVisible({ timeout: 10_000 });

    const uploadBtn = page.getByTestId('upload-screenshot-canvas');
    await expect(uploadBtn).toBeVisible();
    await expect(uploadBtn).toHaveText('Upload Screenshot');
  });

  test('upload button disappears when image is pasted', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByTestId('empty-state')).toBeVisible({ timeout: 10_000 });

    await pasteImageFromFile(page, FIXTURE);

    await expect(page.getByTestId('empty-state')).not.toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('upload-screenshot-canvas')).not.toBeVisible();
  });
});
