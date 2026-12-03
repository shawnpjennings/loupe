import { test, expect } from '../fixtures';

test.describe('lo-acb: Header layout — VIEW label, view switcher, workspace tab title', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('VIEW label is visible next to view switcher icons', async ({ page }) => {
    const viewLabel = page.getByText('View', { exact: true }).first();
    await expect(viewLabel).toBeVisible();
  });

  test('VIEW group holds Capture + Focus; Lens selectors live in PANELS', async ({ page }) => {
    const navGroup = page.getByTestId('view-nav-group');
    await expect(navGroup).toBeVisible();
    await expect(navGroup.getByTestId('nav-capture')).toBeVisible();
    await expect(navGroup.getByTestId('focus-toggle')).toBeVisible();
    // Kanban/Table/Mission are Lens content now (lo-j4u3) — in the PANELS group.
    const panelGroup = page.getByTestId('panel-nav-group');
    await expect(panelGroup.getByTestId('panel-toggle-board')).toBeVisible();
    await expect(panelGroup.getByTestId('panel-toggle-table')).toBeVisible();
    await expect(panelGroup.getByTestId('panel-toggle-mission')).toBeVisible();
  });

  test('NEW BEAD button is gold/accent colored and at top-right', async ({ page }) => {
    const newBeadBtn = page.getByRole('button', { name: 'New Bead' });
    await expect(newBeadBtn).toBeVisible();
    await expect(newBeadBtn).toHaveClass(/bg-loupe-accent/);

    // Should be in the right portion of the page
    const box = await newBeadBtn.boundingBox();
    expect(box).not.toBeNull();
    const viewport = page.viewportSize();
    expect(box!.x).toBeGreaterThan(viewport!.width * 0.6);
  });

  test('browser tab title includes workspace name', async ({ page }) => {
    // Tab title should show workspace name
    await expect(page).toHaveTitle(/loupe/i);
  });

  test('Save Images button appears when canvas has an image', async ({ page }) => {
    // Upload an image to trigger Save Images visibility
    const uploadBtn = page.getByTestId('upload-screenshot-canvas');
    const [fileChooser] = await Promise.all([page.waitForEvent('filechooser'), uploadBtn.click()]);
    await fileChooser.setFiles('test-screenshot.png');

    // Save Images should now be visible
    const saveImagesBtn = page.getByRole('button', { name: 'Save Images' });
    await expect(saveImagesBtn).toBeVisible({ timeout: 5000 });
  });

  test('header layout does not overflow at 1280px width', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await page.getByTestId('reset-layout-btn').click();

    await expect(page.getByRole('button', { name: 'New Bead' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Quick Bead' })).not.toBeVisible();

    const viewNav = page.getByTestId('view-nav-group');
    await viewNav.scrollIntoViewIfNeeded();
    await expect(page.getByTestId('nav-capture')).toBeVisible();
    await expect(page.getByTestId('panel-toggle-board')).toBeVisible();
  });
});
