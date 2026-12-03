import { test, expect } from '../fixtures';

/**
 * lo-xwj0 — Table layout for the inline sort row: the "N issues" count moves to
 * the LEFT next to LOUPE + the live indicator, and the sort row sits top-right
 * where the dropdowns were. Each dimension's glyph is a CSS-drawn shape (not a
 * font character) so all four states are the same height: □ hidden · ■ shown ·
 * ▲ asc · ▼ desc.
 */
test.describe('Table sort-row layout + glyph shapes [lo-xwj0]', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
    await page.goto('/list');
    await expect(page.getByTestId('list-table')).toBeVisible({ timeout: 20000 });
  });

  test('the issue count sits in the left workspace group, left of the sort row', async ({
    page,
  }) => {
    const count = page.getByTestId('table-workspace').getByText(/\d+\s+issues/);
    await expect(count).toBeVisible();
    const countBox = await count.boundingBox();
    const sortBox = await page.getByTestId('list-sort').boundingBox();
    // Count is to the LEFT of the sort row.
    expect(countBox!.x).toBeLessThan(sortBox!.x);
  });

  test('glyphs are CSS shapes of a uniform height across all four states', async ({ page }) => {
    // Default: priority is the sort (▲/▼), the rest are shown squares (■).
    await expect(page.getByTestId('list-sort-glyph-priority')).toHaveAttribute(
      'data-state',
      /asc|desc/,
    );
    await expect(page.getByTestId('list-sort-glyph-status')).toHaveAttribute('data-state', 'shown');

    // Hide a column → its glyph becomes the outlined square (□).
    await page.getByTestId('list-sort-glyph-status').click();
    await expect(page.getByTestId('list-sort-glyph-status')).toHaveAttribute(
      'data-state',
      'hidden',
    );

    // All rendered shapes are the same height (drawn, not font glyphs).
    const heights = await page
      .locator('.sort-opt__shape')
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    expect(new Set(heights).size).toBe(1);
  });
});
