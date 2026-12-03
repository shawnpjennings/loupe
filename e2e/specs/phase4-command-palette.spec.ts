import { test, expect } from '../fixtures';
import { resetShellStorage } from '../helpers/reset-shell-storage';

test.describe('Command palette (Phase 4)', () => {
  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
  });

  test('Ctrl+K opens palette with view and action items', async ({ page }) => {
    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('command-palette')).toBeVisible();
    await expect(page.getByTestId('command-palette-input')).toBeFocused();
    await expect(page.getByTestId('command-palette-item-go-to-board')).toBeVisible();
    await expect(page.getByTestId('command-palette-item-go-to-list')).toBeVisible();
    await expect(page.getByTestId('command-palette-item-new-bead')).toBeVisible();
  });

  test('palette navigates to board view', async ({ page }) => {
    await page.keyboard.press('Control+k');
    await page.getByTestId('command-palette-item-go-to-board').click();
    await expect(page.getByTestId('command-palette')).not.toBeVisible();
    await expect(page).toHaveURL(/\/kanban/);
    await expect(page.getByTestId('kanban-board')).toBeVisible();
  });

  test('Escape closes palette', async ({ page }) => {
    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('command-palette')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('command-palette')).not.toBeVisible();
  });
});

test.describe('Unified filter bar (Phase 4)', () => {
  test('list view no longer renders the ready filter bar (moved to Kanban)', async ({ page }) => {
    // lo-cwvm/lo-aowh moved the ready-work filter off /list onto the Kanban panel.
    await resetShellStorage(page);
    await page.goto('/list');
    await expect(page.getByTestId('list-view')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('list-filter-bar')).toHaveCount(0);
    await expect(page.getByTestId('filter-ready')).toHaveCount(0);
  });

  test('kanban shows ready filter chip', async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/kanban');
    await expect(page.getByTestId('kanban-filter-bar')).toBeVisible();
    await expect(page.getByTestId('filter-ready')).toBeVisible();
  });
});
