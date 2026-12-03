import { test, expect } from '../fixtures';

test.describe('Focus Mode', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('F11 hides sidebar and form panel, second F11 restores', async ({ page }) => {
    await expect(page.getByTestId('sidebar')).toBeVisible();
    await expect(page.getByTestId('right-sidebar')).toBeVisible();

    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F11', bubbles: true }));
    });
    await page.waitForTimeout(400);

    await expect(page.getByTestId('sidebar')).not.toBeVisible();
    await expect(page.getByTestId('right-sidebar')).not.toBeVisible();

    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F11', bubbles: true }));
    });
    await page.waitForTimeout(400);

    await expect(page.getByTestId('sidebar')).toBeVisible();
    await expect(page.getByTestId('right-sidebar')).toBeVisible();
  });

  test('focus toggle button works', async ({ page }) => {
    const toggleBtn = page.getByTestId('focus-toggle');
    await expect(toggleBtn).toBeVisible();

    await toggleBtn.click();
    await page.waitForTimeout(400);

    await expect(page.getByTestId('sidebar')).not.toBeVisible();

    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F11', bubbles: true }));
    });
    await page.waitForTimeout(400);

    await expect(page.getByTestId('sidebar')).toBeVisible();
  });

  test('Escape exits focus mode', async ({ page }) => {
    await page.getByTestId('focus-toggle').click();
    await page.waitForTimeout(400);

    await expect(page.getByTestId('sidebar')).not.toBeVisible();

    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await page.waitForTimeout(400);

    await expect(page.getByTestId('sidebar')).toBeVisible();
  });
});
