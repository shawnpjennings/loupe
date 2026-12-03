import { test, expect } from '../fixtures';

/**
 * lo-u5gt — "Sort options in list view do not work." Verified stale: the TABLE
 * view's column sort works (the StrictMode double-fire that once cancelled the
 * direction toggle was already fixed in ListView.handleSort). This spec guards
 * the working behavior: clicking PRIORITY sorts ascending then toggles to
 * descending, and clicking TITLE reorders the rows.
 *
 * (The bead's separate "add a sortable date/time column" ask is net-new feature
 * scope, split into its own bead.)
 */

function priorityRank(text: string): number {
  const m = text.match(/P(\d)/);
  return m ? Number(m[1]) : 99;
}

test.describe('lo-u5gt — TABLE column sort', () => {
  test('PRIORITY sorts ascending then descending; TITLE reorders rows', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-title')).toBeVisible({ timeout: 15000 });

    // Activate the TABLE view (header toggle), then wait for rows.
    await page
      .getByRole('button', { name: /^table$/i })
      .last()
      .click();
    const table = page.getByTestId('list-table');
    await expect(table.locator('tbody tr').first()).toBeVisible({ timeout: 15000 });

    const th = (label: string) => table.locator('thead th', { hasText: label }).first();
    const priorities = async () =>
      (await table.locator('tbody tr td:nth-child(5)').allInnerTexts())
        .slice(0, 12)
        .map(priorityRank)
        .filter((n) => n !== 99);
    const titles = async () =>
      (await table.locator('tbody tr td:nth-child(3)').allInnerTexts()).slice(0, 10);

    // Switch the sort field to TITLE first (the default is priority-asc, so
    // clicking PRIORITY immediately would just toggle its direction).
    await th('TITLE').click();
    await page.waitForTimeout(500);
    const titleOrder = await titles();

    // Switch to PRIORITY — changing the field resets direction to ascending.
    await th('PRIORITY').click();
    await page.waitForTimeout(500);
    const asc = await priorities();
    expect(asc.length).toBeGreaterThan(3);
    for (let i = 1; i < asc.length; i++) expect(asc[i]).toBeGreaterThanOrEqual(asc[i - 1]);
    const priorityOrder = await titles();

    // TITLE and PRIORITY produce different row orderings → sort is live.
    expect(JSON.stringify(titleOrder)).not.toBe(JSON.stringify(priorityOrder));

    // Toggle PRIORITY → descending (non-increasing rank).
    await th('PRIORITY').click();
    await page.waitForTimeout(500);
    const desc = await priorities();
    for (let i = 1; i < desc.length; i++) expect(desc[i]).toBeLessThanOrEqual(desc[i - 1]);
    expect(JSON.stringify(asc)).not.toBe(JSON.stringify(desc));
  });
});
