import { test, expect } from '../fixtures';

test.describe('Sidebar No Saved Images [lo-15u]', () => {
  test('Saved Images section is gone from the sidebar on capture view', async ({ page }) => {
    // Load app
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // Assert sidebar is visible
    const sidebar = page.getByTestId('sidebar');
    await expect(sidebar).toBeVisible({ timeout: 10000 });

    // Assert NO element in the sidebar contains text 'Saved Images'
    await expect(sidebar.getByText(/saved images/i)).not.toBeVisible();

    // Assert NO element in the sidebar contains text 'No images saved yet'
    await expect(sidebar.getByText(/no images saved yet/i)).not.toBeVisible();
  });

  test('Saved Images section is gone from the sidebar on kanban view', async ({ page }) => {
    // Navigate to /kanban
    await page.goto('/kanban');
    await page.waitForLoadState('domcontentloaded');

    // lo-41lp: the Kanban view is Kanban + Detail — switch the List panel on beside it.
    await page.getByTestId('panel-toggle-beadList').click();
    const sidebar = page.getByTestId('sidebar');
    await expect(sidebar).toBeVisible({ timeout: 10000 });

    // Assert no 'Saved Images' text in sidebar on kanban view either
    await expect(sidebar.getByText(/saved images/i)).not.toBeVisible();
    await expect(sidebar.getByText(/no images saved yet/i)).not.toBeVisible();
  });
});
