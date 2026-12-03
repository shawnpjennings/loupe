import { test, expect } from '../fixtures';

/**
 * lo-ygg7 — Shawn renamed the BROWSE panel group to LENS (2026-10-04). lo-41lp
 * (2026-10-08) then removed the group altogether: Table / Kanban / Mission are
 * ordinary panels with their own PANELS toggles. This pins the end state —
 * neither BROWSE nor LENS labels the header, and the Table toggle opens a panel
 * titled Table. Read-only: no beads are created, so there is nothing to clean up.
 */
test.describe('No BROWSE or LENS group in the header [lo-ygg7, superseded by lo-41lp]', () => {
  test('the PANELS row has no BROWSE or LENS label', async ({ page }) => {
    await page.goto('/');
    const header = page.getByTestId('app-chrome');
    await expect(page.getByTestId('panel-nav-group')).toBeVisible({ timeout: 20000 });
    await expect(header.getByText('Lens', { exact: true })).toHaveCount(0);
    await expect(header.getByText('Browse', { exact: true })).toHaveCount(0);
  });

  test('the Table toggle opens a panel titled Table', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('panel-toggle-table')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('panel-toggle-table').click();
    const panel = page.getByTestId('table-panel');
    await expect(panel).toBeVisible({ timeout: 15000 });
    await expect(panel).toContainText('Table');
  });
});
