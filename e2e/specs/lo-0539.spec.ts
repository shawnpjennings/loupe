import { test, expect } from '../fixtures';

/**
 * lo-0539 — Rename the user-facing "Board" label to "Kanban" in the header
 * view-switch button, the panel toggle, and the panel title.
 */
test.describe('Kanban view is labelled "Kanban", not "Board" [lo-0539]', () => {
  test('header view button + panel toggle read Kanban', async ({ page }) => {
    await page.goto('/');
    // Header VIEW button (was "Board").
    await expect(page.getByTestId('nav-kanban')).toContainText('Kanban', { timeout: 20000 });
    // Header PANELS toggle for the board panel (was "Board").
    await expect(page.getByTestId('panel-toggle-board')).toContainText('Kanban');
  });

  test('the panel title reads Kanban on the kanban view', async ({ page }) => {
    await page.goto('/kanban');
    await expect(page.getByTestId('kanban-board')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('kanban-panel')).toContainText('Kanban');
  });
});
