import { test, expect } from '../fixtures';

test.describe('lo-tcwj: List view', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('loupe.beadViewMode', 'status');
    });
    await page.goto('/list');
    await expect(page.getByTestId('list-view')).toBeVisible({ timeout: 10_000 });
  });

  test('List view renders with table and issue rows', async ({ page }) => {
    const listView = page.getByTestId('list-view');
    await listView.scrollIntoViewIfNeeded();

    const table = page.getByTestId('list-table');
    await expect(table).toBeVisible({ timeout: 10_000 });

    // Should have at least one row
    const rows = table.locator('tbody tr');
    await expect(rows.first()).toBeVisible({ timeout: 15_000 });
    const count = await rows.count();
    expect(count).toBeGreaterThan(0);
  });

  test('List view icon is highlighted when active', async ({ page }) => {
    const listBtn = page.getByTestId('panel-toggle-table');
    // Active nav in the chalkboard shell uses inverted fill (bg-shell-fg), not the old accent.
    await expect(listBtn).toHaveClass(/bg-shell-fg/);
    await expect(listBtn).not.toBeDisabled();
  });

  test('column headers are sortable', async ({ page }) => {
    // Default sort is Priority ascending
    const priorityHeader = page.locator('th:has-text("Priority")');
    await expect(priorityHeader).toBeVisible();
    await expect(priorityHeader).toContainText('▲');

    // Click to toggle to descending
    await priorityHeader.click();
    await expect(priorityHeader).toContainText('▼');

    // Click a different column (Status) to sort by it ascending
    const statusHeader = page.locator('th:has-text("Status")');
    await statusHeader.click();
    await expect(statusHeader).toContainText('▲');
  });

  test('select all checkbox toggles all rows', async ({ page }) => {
    // Wait for rows to load
    const table = page.getByTestId('list-table');
    await table.locator('tbody tr').first().waitFor({ state: 'visible', timeout: 10000 });

    const selectAll = page.getByTestId('select-all');
    await selectAll.check();

    // Bulk action bar should appear
    const bulkBar = page.getByTestId('bulk-action-bar');
    await expect(bulkBar).toBeVisible();
    await expect(bulkBar).toContainText('selected');

    // Uncheck all
    await selectAll.uncheck();
    await expect(bulkBar).not.toBeVisible();
  });

  test('clicking bead title navigates to bead editor', async ({ page }) => {
    // Wait for rows
    const table = page.getByTestId('list-table');
    await table.locator('tbody tr').first().waitFor({ state: 'visible', timeout: 10000 });

    // Click first bead title (ID column copies only — same as sidebar)
    const firstTitle = table.locator('tbody tr td:nth-child(3)').first();
    await firstTitle.click();

    // Opens bead inspector in Bead Detail panel (stays on list route)
    await expect(page).toHaveURL('/list');
    const editor = page.getByTestId('bead-editor');
    await expect(editor).toBeVisible({ timeout: 15000 });
  });
});
