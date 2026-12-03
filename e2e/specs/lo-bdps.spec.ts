import { test, expect } from '../fixtures';

/**
 * lo-bdps — duplicate of lo-98fe, filed from the user side: "boxes are filled
 * in by default" but clicking them did nothing. This spec pins the exact
 * reported contract: a filled box means that column's info IS displayed in the
 * List rows; an empty box means it is NOT; a triangle means it's the sort.
 */
test.describe('List squares honestly reflect displayed columns [lo-bdps]', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('bead-sort')).toBeVisible({ timeout: 20000 });
    await page.evaluate(() => {
      localStorage.removeItem('loupe-list-colvis');
      localStorage.removeItem('loupe-bead-sort-dim');
      localStorage.removeItem('loupe-bead-sort-dir');
    });
    await page.reload();
    await expect(page.getByTestId('bead-sort')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('[data-testid^="issue-lo-"]').first()).toBeVisible({
      timeout: 20000,
    });
  });

  test('square state matches what the rows display, for every dimension', async ({ page }) => {
    // Default sort is priority → its glyph is a triangle (asc/desc).
    await expect(page.getByTestId('bead-sort-glyph-priority')).toHaveAttribute(
      'data-state',
      /asc|desc/,
    );

    // Filled squares (ID, TITLE) → their content renders in rows.
    await expect(page.getByTestId('bead-sort-glyph-id')).toHaveAttribute('data-state', 'shown');
    await expect(page.getByTestId('bead-sort-glyph-title')).toHaveAttribute('data-state', 'shown');
    expect(await page.locator('[data-testid^="bead-row-title-"]').count()).toBeGreaterThan(0);

    // Empty squares (STATUS, TYPE, DATE) → no such cells in the rows.
    for (const dim of ['status', 'type', 'updated']) {
      await expect(page.getByTestId(`bead-sort-glyph-${dim}`)).toHaveAttribute(
        'data-state',
        'hidden',
      );
      await expect(page.locator(`[data-testid^="bead-col-${dim}-"]`)).toHaveCount(0);
    }

    // Clicking an empty box fills it AND displays the column — no dead clicks.
    await page.getByTestId('bead-sort-glyph-type').click();
    await expect(page.getByTestId('bead-sort-glyph-type')).toHaveAttribute('data-state', 'shown');
    expect(await page.locator('[data-testid^="bead-col-type-"]').count()).toBeGreaterThan(0);
  });
});
