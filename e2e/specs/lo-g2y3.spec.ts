import { test, expect } from '../fixtures';

/**
 * lo-g2y3 — Sorting the Table by TYPE crashed with
 * "Cannot read properties of undefined (reading 'localeCompare')" and the TYPE
 * column was blank. Two coupled causes: the list endpoints send bd's native
 * `issue_type` while the client reads `type` (so `i.type` was undefined), and
 * the sort comparator called `.localeCompare` on it unguarded. Fixed by
 * normalizing issue_type→type at the api boundary and null-guarding the
 * comparators.
 */
test.describe('Sort by TYPE: no crash + populated column [lo-g2y3]', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
    await page.goto('/list');
    await expect(page.getByTestId('list-table')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('[data-testid^="list-row-"]').first()).toBeVisible({
      timeout: 15000,
    });
  });

  test('clicking TYPE sorts without tripping the ErrorBoundary', async ({ page }) => {
    // Sort by TYPE via the inline sort row (lo-xwj0): click the name.
    await page.getByTestId('list-sort-name-type').click();
    await expect(page.getByTestId('list-sort-opt-type')).toHaveClass(/active/);
    // The crash would have unmounted the tree into the ErrorBoundary fallback.
    await expect(page.getByTestId('error-boundary')).toHaveCount(0);
    await expect(page.getByTestId('list-table')).toBeVisible();
  });

  test('the TYPE column is populated (issue_type normalized to type)', async ({ page }) => {
    // type lives in the 2nd-from-last cell (before the Updated date).
    const firstRow = page.locator('[data-testid^="list-row-"]').first();
    const typeCell = firstRow.locator('td').nth(-2);
    await expect(typeCell).not.toBeEmpty();
    await expect(typeCell).toHaveText(/bug|feature|task|epic|chore/i);
  });
});
