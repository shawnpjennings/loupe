import { test, expect } from '../fixtures';
import { gotoWithLoupeWorkspace } from '../helpers/ensure-loupe-workspace';
import { openWorkspaceMenu } from '../helpers/open-workspace-list';

test.describe('Workspace Switcher', () => {
  test.beforeEach(async ({ page }) => {
    await gotoWithLoupeWorkspace(page);
  });

  test('shows workspace switcher in the header', async ({ page }) => {
    const switcher = page.getByTestId('workspace-switcher');
    await expect(switcher).toBeVisible();
    // lo-2yj6: in the app header, not the List panel.
    await expect(page.getByTestId('app-chrome').getByTestId('workspace-switcher')).toBeVisible();
    await expect(page.getByTestId('sidebar').getByTestId('workspace-switcher')).toHaveCount(0);
  });

  test('displays active workspace name', async ({ page }) => {
    // The active workspace should be "loupe" (the project root; UI renders uppercase)
    const activeWs = page.getByTestId('active-workspace');
    await expect(activeWs).toBeVisible({ timeout: 20_000 });
    await expect(activeWs).toContainText(/loupe/i);
  });

  test('scan toggle shows folder browser', async ({ page }) => {
    await openWorkspaceMenu(page);
    const scanToggle = page.getByTestId('scan-toggle');
    await scanToggle.scrollIntoViewIfNeeded();
    await expect(scanToggle).toBeVisible();
    await expect(scanToggle).toHaveText('Browse');

    await scanToggle.click();
    const folderBrowser = page.getByTestId('folder-browser');
    await folderBrowser.scrollIntoViewIfNeeded();
    await expect(folderBrowser).toBeVisible({ timeout: 10_000 });
  });

  test('folder browser shows directory listing', async ({ page }) => {
    await openWorkspaceMenu(page);
    await page.getByTestId('scan-toggle').click();
    const folderBrowser = page.getByTestId('folder-browser');
    await folderBrowser.scrollIntoViewIfNeeded();
    await expect(folderBrowser).toBeVisible({ timeout: 10_000 });

    // Should show the list area and path input
    const list = page.getByTestId('folder-browser-list');
    await expect(list).toBeVisible();
    const pathInput = page.getByTestId('folder-browser-path-input');
    await expect(pathInput).toBeVisible();
  });

  test('folder browser navigate with invalid path shows error', async ({ page }) => {
    await openWorkspaceMenu(page);
    await page.getByTestId('scan-toggle').click();
    const folderBrowser = page.getByTestId('folder-browser');
    await folderBrowser.scrollIntoViewIfNeeded();
    await expect(folderBrowser).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('folder-browser-path-input')).toBeVisible({ timeout: 10_000 });
    // Wait for initial browse to finish so Go isn't racing an in-flight load.
    await expect(page.getByTestId('folder-browser-list').getByText('Loading...')).not.toBeVisible({
      timeout: 15_000,
    });

    const pathInput = page.getByTestId('folder-browser-path-input');
    await pathInput.fill('/nonexistent/path/that/does/not/exist');
    await page.getByTestId('folder-browser-go').click();

    // Should show error in the folder browser
    const errorEl = page.getByTestId('folder-browser-error');
    await expect(errorEl).toBeVisible({ timeout: 5000 });
  });

  test('folder browser cancel button closes it', async ({ page }) => {
    await openWorkspaceMenu(page);
    await page.getByTestId('scan-toggle').click();
    const folderBrowser = page.getByTestId('folder-browser');
    await folderBrowser.scrollIntoViewIfNeeded();
    await expect(folderBrowser).toBeVisible({ timeout: 10_000 });

    await page.getByTestId('folder-browser-cancel').click();
    await expect(page.getByTestId('folder-browser')).not.toBeVisible();
  });

  test('recent issues shows issues from active workspace', async ({ page }) => {
    const recentIssues = page.getByTestId('recent-issues');
    await expect(recentIssues).toBeVisible({ timeout: 5000 });

    // Wait for issues to load (polling at 15s, but initial load is immediate).
    // The "Beads" heading was removed (lo-75f7) and the status-filter row was
    // later replaced by the SORT row + search box (lo-xwj0). The search input is
    // the stable list control — it renders whenever the bead list is active. (lo-kzfn)
    await page.waitForTimeout(2000);
    await expect(page.getByTestId('bead-search-input')).toBeVisible();
  });
});
