import { test, expect } from '../fixtures';

test.describe('lo-0j40: View icons correctly mapped to views', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('VIEW = Capture, Focus, Table, Kanban, Mission; PANELS = six toggles (lo-41lp)', async ({
    page,
  }) => {
    const viewNav = page.getByTestId('view-nav-group');
    const views = ['nav-capture', 'focus-toggle', 'nav-table', 'nav-kanban', 'nav-mission'];
    const vx = [];
    for (const id of views) vx.push((await viewNav.getByTestId(id).boundingBox())!.x);
    expect([...vx].sort((a, b) => a - b)).toEqual(vx);

    const panelNav = page.getByTestId('panel-nav-group');
    const panels = [
      'panel-toggle-beadList',
      'panel-toggle-beadDetail',
      'panel-toggle-canvas',
      'panel-toggle-table',
      'panel-toggle-board',
      'panel-toggle-mission',
    ];
    const px = [];
    for (const id of panels) px.push((await panelNav.getByTestId(id).boundingBox())!.x);
    expect([...px].sort((a, b) => a - b)).toEqual(px);
  });

  test('Capture View button navigates to / and highlights', async ({ page }) => {
    await page.goto('/kanban');
    await page.getByTestId('nav-capture').click();
    await expect(page).toHaveURL('/');

    const captureBtn = page.getByTestId('nav-capture');
    await expect(captureBtn).toHaveClass(/bg-shell-fg/);
  });

  test('Kanban View button navigates to /kanban and highlights', async ({ page }) => {
    await page.getByTestId('nav-kanban').click();
    await expect(page).toHaveURL('/kanban');

    await expect(page.getByTestId('nav-kanban')).toHaveClass(/bg-shell-fg/);
    // The Kanban panel toggle reflects what's on screen.
    await expect(page.getByTestId('panel-toggle-board')).toHaveAttribute('aria-pressed', 'true');
  });

  test('Focus Mode button toggles focus and highlights', async ({ page }) => {
    const focusBtn = page.getByTestId('focus-toggle');

    await expect(focusBtn).not.toHaveClass(/bg-shell-fg/);

    await focusBtn.click();
    await page.waitForTimeout(400);

    await expect(page.getByTestId('sidebar')).not.toBeVisible();

    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await page.waitForTimeout(400);

    await expect(page.getByTestId('sidebar')).toBeVisible();
    await expect(focusBtn).not.toHaveClass(/bg-shell-fg/);
  });

  test('Table View button navigates to /list', async ({ page }) => {
    const tableBtn = page.getByTestId('nav-table');
    await expect(tableBtn).toBeEnabled();
    await tableBtn.click();
    await expect(page).toHaveURL('/list');
    await expect(tableBtn).toHaveClass(/bg-shell-fg/);
  });
});
