import { test, expect } from '../fixtures';

/**
 * lo-qzht — with List, Detail and Canvas all toggled off, Capture was a blank
 * screen with no hint. Now an empty state explains it and offers one-click
 * buttons to bring a panel back. Read-only.
 */
test.describe('All panels hidden → empty state with a way back [lo-qzht]', () => {
  test('hide List, Detail and Canvas → empty state; its Detail button restores Detail', async ({
    page,
  }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.goto('/');
    await expect(page.getByTestId('panel-toggle-beadList')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('panels-empty-state')).toHaveCount(0);

    for (const id of ['beadList', 'beadDetail', 'canvas']) {
      await page.getByTestId(`panel-toggle-${id}`).click();
    }
    const empty = page.getByTestId('panels-empty-state');
    await expect(empty).toBeVisible();
    await expect(empty).toContainText('All panels are hidden');
    for (const id of ['beadList', 'beadDetail', 'canvas']) {
      await expect(page.getByTestId(`empty-show-${id}`)).toBeVisible();
    }

    await page.getByTestId('empty-show-beadDetail').click();
    await expect(page.locator('[data-panel-id="beadDetail"]')).toBeVisible();
    await expect(page.getByTestId('panels-empty-state')).toHaveCount(0);
    await expect(page.getByTestId('panel-toggle-beadDetail')).toHaveAttribute('aria-pressed', 'true');
  });
});
