import { test, expect } from '../fixtures';

/**
 * lo-xbcv — In the 4-panel shell, clicking a screenshot thumbnail in the detail
 * panel (BeadEditor variant='inspector', which has no canvas of its own) did
 * nothing visible. Now it pushes the image onto the App CANVAS panel via the
 * shared loupe:canvas-image bridge (non-destructive — adds a slot).
 *
 * Uses lo-int, a demo-seed bead in the suite's own workspace (lo-od5g) whose
 * screenshot lives in that workspace's docs/ticket_images.
 */
test.describe('Detail-panel thumbnail opens the screenshot on the canvas [lo-xbcv]', () => {
  test('clicking a saved screenshot thumbnail loads it onto the canvas', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
    // Canvas starts empty.
    await expect(page.getByTestId('empty-state')).toBeVisible({ timeout: 20000 });

    // Select a bead that has a screenshot — retry the event until the detail
    // panel's thumbnail mounts (the select event can fire before the listener
    // attaches, and getBead is a slow path).
    const thumb = page.getByTestId('bead-editor-screenshot-0');
    await expect(async () => {
      await page.evaluate(() =>
        window.dispatchEvent(new CustomEvent('loupe:select-bead', { detail: { id: 'lo-int' } })),
      );
      await expect(thumb).toBeVisible({ timeout: 2500 });
    }).toPass({ timeout: 30000 });

    await thumb.click();

    // The screenshot now appears on the canvas (empty-state replaced by a slot).
    await expect(page.getByTestId('empty-state')).toHaveCount(0, { timeout: 10000 });
    await expect(page.getByTestId('screenshot-strip')).toBeVisible();
    await expect(page.getByTestId('screenshot-thumb-0')).toBeVisible();
  });
});
