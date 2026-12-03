import { test, expect } from '../fixtures';

/**
 * lo-j4u3 — Shell IA fix (Capture no longer shows an empty, un-hideable
 * panel). Since lo-41lp, Table / Kanban / Mission are ordinary panels with
 * their own PANELS toggles; at Capture none of them is on screen, and a toggle
 * shows/hides its panel in place.
 */
test.describe('Table/Kanban/Mission are panel toggles; Capture shows only its panels [lo-j4u3]', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
  });

  test('at root: only the Capture panels; Table/Kanban/Mission are toggles in PANELS', async ({
    page,
  }) => {
    for (const id of ['table-panel', 'kanban-panel', 'mission-panel']) {
      await expect(page.getByTestId(id)).toHaveCount(0);
    }

    const viewNav = page.getByTestId('view-nav-group');
    await expect(viewNav.getByTestId('nav-capture')).toBeVisible();
    await expect(viewNav.getByTestId('focus-toggle')).toBeVisible();

    const panelNav = page.getByTestId('panel-nav-group');
    await expect(panelNav.getByTestId('panel-toggle-mission')).toBeVisible();
    await expect(panelNav.getByTestId('panel-toggle-table')).toBeVisible();
    await expect(panelNav.getByTestId('panel-toggle-board')).toBeVisible();
  });

  test('the Table toggle shows the Table panel; clicking it again hides it', async ({ page }) => {
    // lo-41lp: panel toggles add/remove a panel in place (a temporary mix) — the URL stays.
    await page.getByTestId('panel-toggle-table').click();
    await expect(page.getByTestId('table-panel')).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    await page.getByTestId('panel-toggle-table').click();
    await expect(page.getByTestId('table-panel')).toHaveCount(0);
    await expect(page.getByTestId('nav-capture')).toHaveAttribute('aria-pressed', 'true');
  });
});
