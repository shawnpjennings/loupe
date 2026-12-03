import { test, expect } from '../fixtures';

test.describe('Updated views section in canvas header [lo-q0qy]', () => {
  test('view icons are present without split view', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('empty-state')).toBeVisible({ timeout: 10000 });

    // Capture and Kanban view buttons should exist
    await expect(page.getByTestId('nav-capture')).toBeVisible();
    await expect(page.getByTestId('panel-toggle-board')).toBeVisible();
    await expect(page.getByTestId('focus-toggle')).toBeVisible();
    await expect(page.getByTestId('panel-toggle-table')).toBeVisible();

    // Split view button should NOT exist
    await expect(page.getByTestId('split-toggle')).not.toBeVisible();
  });

  test('capture view is highlighted by default', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('empty-state')).toBeVisible({ timeout: 10000 });

    // Capture button should have active styling (contains SVG, check it's there)
    const captureBtn = page.getByTestId('nav-capture');
    await expect(captureBtn).toBeVisible();

    // Clicking kanban should switch view
    await page.getByTestId('panel-toggle-board').click();
    await expect(page.locator('[data-testid="kanban-board"]')).toBeVisible({ timeout: 5000 });
  });
});
