import { test, expect } from '../fixtures';

/**
 * lo-yb0u — "No search in list view." The TABLE/list view (/list) has its own
 * search box (`list-search-input`) that filters rows by id/title/label (the List
 * view no longer uses the shared IssueFilterBar — that remains on Kanban). This
 * spec confirms typing in the list view's search box filters the table rows.
 */
test.describe('List view search [lo-yb0u]', () => {
  test('the list view search box filters the table rows by id/title', async ({ page }) => {
    await page.goto('/list');

    const table = page.getByTestId('list-table');
    await expect(table).toBeVisible({ timeout: 15000 });

    const search = page.getByTestId('list-search-input');
    await expect(search).toBeVisible();

    const rows = page.locator('[data-testid^="list-row-"]');
    await expect.poll(() => rows.count(), { timeout: 15000 }).toBeGreaterThan(1);

    const totalBefore = await rows.count();

    // Take a real row id from the table and search for it — ids are unique, so the
    // result set must shrink and that row must remain.
    const firstId = (await rows.first().getAttribute('data-testid'))!.replace('list-row-', '');
    expect(firstId).toBeTruthy();

    await search.fill(firstId);

    await expect(page.getByTestId(`list-row-${firstId}`)).toBeVisible();
    await expect.poll(() => rows.count(), { timeout: 5000 }).toBeLessThan(totalBefore);

    // Every remaining row matches the query (id or title contains it).
    const remaining = await rows.count();
    for (let i = 0; i < remaining; i++) {
      const id = (await rows.nth(i).getAttribute('data-testid'))!.replace('list-row-', '');
      const text = (await rows.nth(i).innerText()).toLowerCase();
      expect(id === firstId || text.includes(firstId.toLowerCase())).toBe(true);
    }

    // Clearing the box restores the full set.
    await search.fill('');
    await expect.poll(() => rows.count(), { timeout: 5000 }).toBe(totalBefore);
  });
});
