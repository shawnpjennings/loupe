import { test, expect } from '../fixtures';

/**
 * lo-kzfn — 17 e2e specs went stale after UI redesigns (sort-row, accordion
 * sidebar, ready-filter move to Kanban) because they asserted testids that no
 * longer existed. The 2026-07-16 triage re-anchored them; this spec pins the
 * anchor testids those specs now rely on, so app-side renames fail HERE with
 * an explicit message instead of as mysterious timeouts across the suite.
 */
test.describe('Spec anchor testids exist in the live UI [lo-kzfn]', () => {
  test('Table (/list) anchors: sort row, status chips, own search input', async ({ page }) => {
    await page.goto('/list');
    await expect(page.getByTestId('list-table')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('list-sort')).toBeVisible();
    await expect(page.getByTestId('list-chip-open')).toBeVisible();
    await expect(page.getByTestId('list-search-input')).toBeVisible();
    // The shared filter bar does NOT render on /list (lo-cwvm moved it).
    await expect(page.getByTestId('list-filter-bar')).toHaveCount(0);
    await expect(page.getByTestId('filter-ready')).toHaveCount(0);
  });

  test('Sidebar anchors: bead accordion and search input', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('bead-accordion')).toBeVisible();
    await expect(page.getByTestId('bead-search-input')).toBeVisible();
  });

  test('Kanban anchors: the ready filter lives here now', async ({ page }) => {
    await page.goto('/kanban');
    await expect(page.getByTestId('kanban-filter-bar')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('filter-ready')).toBeVisible();
  });
});
