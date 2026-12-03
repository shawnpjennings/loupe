import { test, expect } from '../fixtures';

/**
 * lo-eadm — List view redesign (from the Claude Design "Loupe List" mockup):
 *   • priority rendered as a token-colored dot (not raw-palette text)
 *   • status rendered with the StatusGlyph icon + label
 *   • a status filter-chips row (All / Open / Active / Blocked / Done)
 *   • a footer (the registration corner marks were later REMOVED from the
 *     Table by lo-5zh0 — they collided with corner content; lo-5zh0.spec.ts
 *     guards their absence)
 * Must not regress the existing table contract (7 columns, sort row, testids).
 */
test.describe('List view redesign [lo-eadm]', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
    await page.goto('/list');
    await expect(page.getByTestId('list-view')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('list-table')).toBeVisible({ timeout: 20000 });
  });

  test('renders priority dots and a footer', async ({ page }) => {
    // priority dots replace the old raw-palette text
    await expect(page.locator('[data-testid^="list-priority-dot-"]').first()).toBeVisible();
    // footer is present and totals the beads
    await expect(page.getByTestId('list-footer')).toBeVisible();
    await expect(page.getByTestId('list-footer')).toContainText('beads');
  });

  test('status filter chips narrow the rows and stay mutually exclusive', async ({ page }) => {
    const chips = page.getByTestId('list-status-chips');
    await expect(chips).toBeVisible();
    for (const key of ['all', 'open', 'in_progress', 'blocked', 'closed']) {
      await expect(page.getByTestId(`list-chip-${key}`)).toBeVisible();
    }
    // 'All' is the default selection
    await expect(page.getByTestId('list-chip-all')).toHaveAttribute('aria-pressed', 'true');

    const allRows = await page.locator('[data-testid^="list-row-"]').count();

    // Filtering to a single status never shows more rows than 'All', and flips
    // the pressed state to that chip (mutually exclusive with 'All').
    await page.getByTestId('list-chip-blocked').click();
    await expect(page.getByTestId('list-chip-blocked')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('list-chip-all')).toHaveAttribute('aria-pressed', 'false');
    const blockedRows = await page.locator('[data-testid^="list-row-"]').count();
    expect(blockedRows).toBeLessThanOrEqual(allRows);

    // Back to All restores the full set.
    await page.getByTestId('list-chip-all').click();
    await expect(page.getByTestId('list-chip-all')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.locator('[data-testid^="list-row-"]').count()).toBe(allRows);
  });

  test('does not regress the table contract (7 columns + sort row)', async ({ page }) => {
    await expect(page.getByTestId('list-sort')).toBeVisible();
    await expect(page.locator('[data-testid="list-table"] thead th')).toHaveCount(7);
  });
});
