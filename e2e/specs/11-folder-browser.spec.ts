import { test, expect } from '../fixtures';
import { openWorkspaceMenu } from '../helpers/open-workspace-list';

test.describe('Folder Browser', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    // Browse lives in the header workspace menu (lo-2yj6).
    await openWorkspaceMenu(page);
    const browseBtn = page.getByTestId('scan-toggle');
    await browseBtn.scrollIntoViewIfNeeded();
    await browseBtn.click();
    const browser = page.getByTestId('folder-browser');
    await browser.scrollIntoViewIfNeeded();
    await expect(browser).toBeVisible({ timeout: 10_000 });
  });

  test('renders folder browser with all sections', async ({ page }) => {
    await expect(page.getByTestId('folder-browser-breadcrumb')).toBeVisible();
    // Path input
    await expect(page.getByTestId('folder-browser-path-input')).toBeVisible();
    // Go button
    await expect(page.getByTestId('folder-browser-go')).toBeVisible();
    // List area
    await expect(page.getByTestId('folder-browser-list')).toBeVisible();
    const selectBtn = page.getByTestId('folder-browser-select');
    await selectBtn.scrollIntoViewIfNeeded();
    await expect(selectBtn).toBeVisible();
    // Cancel button
    await expect(page.getByTestId('folder-browser-cancel')).toBeVisible();
  });

  test('defaults to ~/projects and shows directory entries', async ({ page }) => {
    // The path input should contain something like ~/projects
    const pathInput = page.getByTestId('folder-browser-path-input');
    const pathValue = await pathInput.inputValue();
    expect(pathValue).toContain('projects');

    // Should show at least the loupe directory
    const list = page.getByTestId('folder-browser-list');
    await expect(list).toBeVisible();

    // Wait for entries to load
    await page.waitForTimeout(500);
    const entries = page.locator('[data-testid^="folder-entry-"]');
    const count = await entries.count();
    expect(count).toBeGreaterThan(0);
  });

  test('shows BEADS badges on workspaces with .beads/', async ({ page }) => {
    // Navigate to ~/projects which should have loupe (which has .beads/)
    await page.waitForTimeout(500);

    // Loupe should have a BEADS badge (amber dot)
    const loupeBadge = page.getByTestId('beads-badge-loupe');
    await expect(loupeBadge).toBeVisible({ timeout: 5000 });
  });

  test('navigates into directory on parent click', async ({ page }) => {
    const pathInput = page.getByTestId('folder-browser-path-input');
    const parentBtn = page.getByTestId('folder-browser-parent');
    await expect(parentBtn).toBeVisible({ timeout: 5000 });

    const pathBefore = await pathInput.inputValue();
    await parentBtn.click();
    await expect(pathInput).not.toHaveValue(pathBefore, { timeout: 5000 });
  });

  test('path input navigates to typed path', async ({ page }) => {
    const pathInput = page.getByTestId('folder-browser-path-input');
    await pathInput.fill('/tmp');
    await page.getByTestId('folder-browser-go').click();

    // Should navigate and update breadcrumb
    await page.waitForTimeout(500);
    const updatedPath = await pathInput.inputValue();
    expect(updatedPath).toBe('/tmp');
  });

  test('selecting a folder enables and updates select button', async ({ page }) => {
    // Wait for entries to load
    await page.waitForTimeout(500);
    const entries = page.locator('[data-testid^="folder-entry-"]');
    const count = await entries.count();

    if (count > 0) {
      // Click the first entry
      await entries.first().click();

      // The select button should now be enabled and show the folder name
      const selectBtn = page.getByTestId('folder-browser-select');
      await expect(selectBtn).toBeEnabled();
      const btnText = await selectBtn.textContent();
      expect(btnText).toContain('Select "');
    }
  });

  test('breadcrumb navigation works', async ({ page }) => {
    // There should be at least one breadcrumb segment (root /)
    const rootCrumb = page.getByTestId('breadcrumb-0');
    await expect(rootCrumb).toBeVisible();

    // Click the root breadcrumb
    await rootCrumb.click();
    await page.waitForTimeout(500);

    // Path should now be /
    const pathInput = page.getByTestId('folder-browser-path-input');
    const pathValue = await pathInput.inputValue();
    expect(pathValue).toBe('/');
  });

  test('invalid path shows error message', async ({ page }) => {
    const pathInput = page.getByTestId('folder-browser-path-input');
    await pathInput.fill('/this/path/definitely/does/not/exist');
    await page.getByTestId('folder-browser-go').click();

    const errorEl = page.getByTestId('folder-browser-error');
    await expect(errorEl).toBeVisible({ timeout: 5000 });
  });

  test('setup wizard shows browse button', async ({ page }) => {
    // Close the scan folder browser first
    await page.getByTestId('folder-browser-cancel').click();

    // Open setup wizard
    await page.getByTestId('setup-toggle').click();
    await expect(page.getByTestId('setup-wizard')).toBeVisible();

    // Browse button should be present
    const browseBtn = page.getByTestId('setup-browse-btn');
    await expect(browseBtn).toBeVisible();

    // Click browse to open folder browser inside setup wizard
    await browseBtn.click();
    const setupBrowser = page.locator(
      '[data-testid="setup-wizard"] [data-testid="folder-browser"]',
    );
    await expect(setupBrowser).toBeVisible();
  });
});
