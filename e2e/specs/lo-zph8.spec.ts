import { test, expect } from '../fixtures';

/**
 * lo-zph8 — Sortable Updated date column in the TABLE view. We MOCK /api/issues/all
 * with controlled updated_at values (so the test is deterministic and independent
 * of the real, occasionally-flaky fetch): the column shows YYYY-MM-DD and the
 * header sorts newest-first then oldest-first.
 */
const ISSUES = [
  {
    id: 'lo-z-old',
    title: 'Oldest',
    status: 'open',
    priority: 2,
    type: 'task',
    labels: [],
    updated_at: '2026-01-05T10:00:00Z',
  },
  {
    id: 'lo-z-new',
    title: 'Newest',
    status: 'open',
    priority: 2,
    type: 'task',
    labels: [],
    updated_at: '2026-06-20T10:00:00Z',
  },
  {
    id: 'lo-z-mid',
    title: 'Middle',
    status: 'open',
    priority: 2,
    type: 'task',
    labels: [],
    updated_at: '2026-03-15T10:00:00Z',
  },
];

test.describe('TABLE updated-date column [lo-zph8]', () => {
  const updatedCells = async (page: import('@playwright/test').Page): Promise<string[]> => {
    const cells = page.locator('[data-testid^="list-updated-"]');
    await expect.poll(() => cells.count(), { timeout: 15000 }).toBe(ISSUES.length);
    const out: string[] = [];
    const n = await cells.count();
    for (let i = 0; i < n; i++) out.push((await cells.nth(i).innerText()).trim());
    return out;
  };

  const clickUpdatedHeader = async (page: import('@playwright/test').Page): Promise<void> => {
    await page.locator('[data-testid="list-table"] thead th', { hasText: 'Updated' }).click();
  };

  test('shows a date column that sorts newest-first then oldest-first', async ({ page }) => {
    await page.route('**/api/issues/all', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ issues: ISSUES }),
      }),
    );

    await page.goto('/list');
    await expect(page.getByTestId('list-table')).toBeVisible({ timeout: 15000 });
    await expect(
      page.locator('[data-testid="list-table"] thead th', { hasText: 'Updated' }),
    ).toBeVisible();

    // Cells render as YYYY-MM-DD.
    const initial = await updatedCells(page);
    expect(initial.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))).toBe(true);

    // First click → descending (newest first).
    await clickUpdatedHeader(page);
    await expect
      .poll(async () => (await updatedCells(page)).join(','), { timeout: 10000 })
      .toBe('2026-06-20,2026-03-15,2026-01-05');

    // Second click → ascending (oldest first).
    await clickUpdatedHeader(page);
    await expect
      .poll(async () => (await updatedCells(page)).join(','), { timeout: 10000 })
      .toBe('2026-01-05,2026-03-15,2026-06-20');

    await page.unroute('**/api/issues/all');
  });
});
