import { test, expect } from '../fixtures';

/**
 * lo-63ok — Free-text search on the List and Kanban views. Both match id + title
 * (case-insensitive) and filter the rows/cards live. The List view uses its own
 * `list-search-input`; Kanban uses the shared IssueFilterBar (`filter-search`
 * inside `kanban-filter-bar`). This spec verifies both without depending on
 * specific workspace data: a no-match query empties the view, clearing restores it.
 */
test.describe('Filter bar free-text search [lo-63ok]', () => {
  test('List view: search filters rows and clears back', async ({ page }) => {
    await page.goto('/list');

    const search = page.getByTestId('list-search-input');
    await expect(search).toBeVisible();

    const rows = page.locator('[data-testid^="list-row-"]');
    await expect(rows.first()).toBeVisible({ timeout: 15000 });
    const total = await rows.count();
    expect(total).toBeGreaterThan(0);

    // A query that cannot match any id/title empties the table.
    await search.fill('zzqqxx-no-such-bead');
    await expect(rows).toHaveCount(0);

    // Clearing restores the full set.
    await search.fill('');
    await expect(rows).toHaveCount(total);
  });

  test('Kanban view: search filters cards and clears back', async ({ page }) => {
    await page.goto('/kanban');

    const search = page.getByTestId('kanban-filter-bar').getByTestId('filter-search');
    await expect(search).toBeVisible();

    const cards = page.locator('[data-testid^="kanban-card-"]');
    await expect(cards.first()).toBeVisible({ timeout: 15000 });
    const total = await cards.count();
    expect(total).toBeGreaterThan(0);

    await search.fill('zzqqxx-no-such-bead');
    await expect(cards).toHaveCount(0);

    await search.fill('');
    await expect(cards).toHaveCount(total);
  });
});
