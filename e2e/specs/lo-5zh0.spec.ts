import { test, expect } from '../fixtures';

/**
 * lo-5zh0 — the jeweler registration corner marks collided with the Table
 * view's content (workspace name top-left, EPIC toggle top-right, SORTED/BEADS
 * footers). The Table renders no reg-marks now; the Canvas panel keeps its
 * four (it has empty margins, where the motif belongs).
 */
test.describe('No frame marks in Table view corners [lo-5zh0]', () => {
  test('Table view has zero reg-marks; Canvas panel keeps its four', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('bead-sort')).toBeVisible({ timeout: 20000 });

    // Canvas panel (empty state) still carries the motif.
    await expect(page.locator('.reg-mark')).toHaveCount(4);

    await page.goto('/list');
    const table = page.getByTestId('list-view');
    await expect(table).toBeVisible({ timeout: 20000 });
    await expect(table.locator('.reg-mark')).toHaveCount(0);
  });
});
