import { test, expect } from '../fixtures';

/**
 * lo-aowh / lo-xwj0 — The Table's SORT/FILTER SegDropdowns were replaced by an
 * inline sort row (lo-xwj0). Each dimension is one self-describing glyph:
 *   □ column hidden · ■ column shown · ▲ active sort asc · ▼ active sort desc.
 * Click the NAME → make it the sort (and flip direction on repeat); click the
 * GLYPH → toggle that column's visibility. Visibility is remembered
 * independently of the sort. The Table has no filter-values row — its column
 * headers cover filtering.
 */
test.describe('Table inline sort row [lo-aowh]', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
    await page.goto('/list');
    await expect(page.getByTestId('list-view')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('list-table')).toBeVisible({ timeout: 20000 });
  });

  test('the sort row renders every dimension and the table has six columns', async ({ page }) => {
    await expect(page.getByTestId('list-sort')).toBeVisible();
    for (const dim of ['type', 'priority', 'status', 'title', 'id', 'updated', 'epic']) {
      await expect(page.getByTestId(`list-sort-opt-${dim}`)).toBeVisible();
    }
    // checkbox col + 6 data columns
    await expect(page.locator('[data-testid="list-table"] thead th')).toHaveCount(7);
  });

  test('clicking a glyph hides that column without changing the sort', async ({ page }) => {
    const typeHeader = page.locator('[data-testid="list-table"] thead th', { hasText: 'Type' });
    await expect(typeHeader).toHaveCount(1);

    await page.getByTestId('list-sort-glyph-type').click();

    await expect(typeHeader).toHaveCount(0);
    await expect(page.getByTestId('list-sort-glyph-type')).toHaveAttribute('data-state', 'hidden');
    // The sort (priority) is untouched by a column toggle.
    await expect(page.getByTestId('list-sort-opt-priority')).toHaveClass(/active/);
  });

  test('clicking a name sets the sort; clicking again flips direction', async ({ page }) => {
    await page.getByTestId('list-sort-name-status').click();
    await expect(page.getByTestId('list-sort-opt-status')).toHaveClass(/active/);
    await expect(page.getByTestId('list-sort-glyph-status')).toHaveAttribute('data-state', 'asc');
    // The previous sort reverts to a normal shown column (▼/▲ → ■), not lost.
    await expect(page.getByTestId('list-sort-glyph-priority')).toHaveAttribute(
      'data-state',
      'shown',
    );

    await page.getByTestId('list-sort-name-status').click();
    await expect(page.getByTestId('list-sort-glyph-status')).toHaveAttribute('data-state', 'desc');
  });

  test('the active-sort column always renders, even if it was hidden', async ({ page }) => {
    // Hide Title, then sort by Title — it must reappear (▼/▲ implies shown).
    await page.getByTestId('list-sort-glyph-title').click();
    await expect(
      page.locator('[data-testid="list-table"] thead th', { hasText: 'Title' }),
    ).toHaveCount(0);

    await page.getByTestId('list-sort-name-title').click();
    await expect(
      page.locator('[data-testid="list-table"] thead th', { hasText: 'Title' }),
    ).toHaveCount(1);
  });

  test('the Table has no filter-values row (headers cover filtering)', async ({ page }) => {
    // Priority had a FILTER box under the old design; the inline row has none.
    await expect(page.getByTestId('list-filter')).toHaveCount(0);
  });

  test('the old IssueFilterBar is gone; search narrows the table and clears back', async ({
    page,
  }) => {
    await expect(page.locator('[data-testid="list-filter-bar"]')).toHaveCount(0);
    const rows = page.locator('[data-testid^="list-row-"]');
    await expect(rows.first()).toBeVisible({ timeout: 15000 });
    await page.getByTestId('list-search-input').fill('zzzz-no-such-bead');
    await expect(rows).toHaveCount(0);
    await page.getByTestId('list-search-clear').click();
    await expect(rows.first()).toBeVisible();
  });

  test('the By Status/By Epic toggle is gone from the Table', async ({ page }) => {
    await expect(
      page.locator('[data-testid="list-view"] [data-testid="bead-view-mode-toggle"]'),
    ).toHaveCount(0);
  });

  test('selecting EPIC groups beads under their parent and hides the flat table', async ({
    page,
  }) => {
    await page.getByTestId('list-sort-name-epic').click();
    await expect(page.getByTestId('list-sort-opt-epic')).toHaveClass(/active/);
    await expect(page.getByTestId('list-view-by-epic')).toBeVisible();
    await expect(page.getByTestId('list-table')).toHaveCount(0);
  });
});
