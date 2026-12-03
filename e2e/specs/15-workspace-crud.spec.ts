import { test, expect } from '../fixtures';
import { openWorkspaceList } from '../helpers/open-workspace-list';

const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

test.describe('Workspace CRUD', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    // The workspace list is collapsed under the active-workspace dropdown in
    // the 4-panel shell — open it before asserting on rows.
    await openWorkspaceList(page);
  });

  test('rename workspace via inline edit', async ({ page }) => {
    // Wait for workspace list to load
    const workspaceList = page.getByTestId('workspace-list');
    await expect(workspaceList).toBeVisible({ timeout: 5000 });

    // Find the first workspace row with a rename button
    const firstRow = page.getByTestId('workspace-row').first();
    // Its current name, to put back at the end. (This used to put back a fixed 'loupe',
    // which named whatever row came first 'loupe' once the suite stopped listing the
    // repo itself: a second "loupe" for every later spec; lo-od5g.)
    const originalName = (
      (await firstRow.getByTestId('workspace-name').textContent()) ?? ''
    ).trim();
    expect(originalName).not.toBe('');
    await firstRow.hover();

    // Click pencil (rename) icon
    const renameBtn = firstRow.getByTestId('workspace-rename-btn');
    await expect(renameBtn).toBeVisible();
    await renameBtn.click();

    // Rename input should appear
    const renameInput = page.getByTestId('workspace-rename-input');
    await expect(renameInput).toBeVisible();

    // Clear and type new name
    await renameInput.fill('Renamed Workspace');
    await page.keyboard.press('Enter');

    // Input should be gone, name should update
    await expect(renameInput).not.toBeVisible();

    // Verify the name changed in the workspace list
    await expect(firstRow.getByTestId('workspace-name')).toContainText('Renamed Workspace');

    // Verify it persists after reload
    await page.reload();
    await page.getByTestId('workspace-switcher').waitFor({ state: 'visible', timeout: 10000 });
    await openWorkspaceList(page);
    const refreshedList = page.getByTestId('workspace-list');
    await expect(refreshedList).toBeVisible({ timeout: 5000 });
    await expect(refreshedList).toContainText('Renamed Workspace');

    // Clean up — rename back to the name it had
    const row = page.getByTestId('workspace-row').first();
    await row.hover();
    await row.getByTestId('workspace-rename-btn').click();
    const input = page.getByTestId('workspace-rename-input');
    await expect(input).toBeVisible();
    await input.fill(originalName);
    await page.keyboard.press('Enter');
    await expect(
      page.getByTestId('workspace-row').first().getByTestId('workspace-name'),
    ).toHaveText(originalName);
  });

  test('delete non-active workspace from registry', async ({ page }) => {
    // First, register a temporary test workspace via API
    const testPath = '/tmp/loupe-crud-test-workspace';
    await page.evaluate(
      async ({ base, path }) => {
        // Create the directory and a fake .beads/ so scan succeeds
        await fetch(`${base}/api/workspace/scan`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path }),
        }).catch(() => {});
      },
      { base: BASE_URL, path: testPath },
    );

    // Reload to see updated list
    await page.reload();
    await page.getByTestId('workspace-switcher').waitFor({ state: 'visible', timeout: 10000 });
    await openWorkspaceList(page);

    const workspaceList = page.getByTestId('workspace-list');
    await expect(workspaceList).toBeVisible({ timeout: 5000 });

    // Find the non-active workspace row (not the one with accent color)
    const rows = page.getByTestId('workspace-row');
    const count = await rows.count();
    expect(count).toBeGreaterThan(1);

    // Find a non-active row and click delete
    let deletedName = '';
    for (let i = 0; i < count; i++) {
      const row = rows.nth(i);
      const nameBtn = row.getByTestId('workspace-name');
      // Check if it's not the active workspace by checking text doesn't match active
      const text = await nameBtn.textContent();
      if (text && !text.includes('loupe')) {
        deletedName = text.trim();
        await row.hover();
        await row.getByTestId('workspace-delete-btn').click();

        // Confirmation should appear
        const confirmBtn = row.getByTestId('workspace-confirm-remove');
        await expect(confirmBtn).toBeVisible();
        await confirmBtn.click();
        break;
      }
    }

    // If we found and deleted a workspace, verify it's gone
    if (deletedName) {
      await page.waitForTimeout(500);
      const listText = await workspaceList.textContent();
      expect(listText).not.toContain(deletedName);
    }
  });

  test('cannot delete active workspace', async ({ page }) => {
    const workspaceList = page.getByTestId('workspace-list');
    await expect(workspaceList).toBeVisible({ timeout: 5000 });

    // Find the active workspace row
    const rows = page.getByTestId('workspace-row');
    const count = await rows.count();

    for (let i = 0; i < count; i++) {
      const row = rows.nth(i);
      const classes = await row.getAttribute('class');
      if (classes?.includes('bg-loupe-accent')) {
        // This is the active workspace row
        await row.hover();
        await row.getByTestId('workspace-delete-btn').click();

        // Click confirm
        const confirmBtn = row.getByTestId('workspace-confirm-remove');
        await expect(confirmBtn).toBeVisible();
        await confirmBtn.click();

        // Should show error
        const errorEl = page.getByTestId('workspace-error');
        await expect(errorEl).toBeVisible({ timeout: 3000 });
        await expect(errorEl).toContainText('active');

        // Workspace should still be in the list
        const activeWs = page.getByTestId('active-workspace');
        await expect(activeWs).toBeVisible();
        break;
      }
    }
  });
});
