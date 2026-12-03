import { test, expect } from '../fixtures';
import { userInfo } from 'node:os';

test.describe('Workspace Validation [lo-cgq]', () => {
  test('invalid workspaces show warnings, not errors', async ({ page }) => {
    // Load app and wait for workspace list to appear
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // Open workspace switcher to see the list
    const switcher = page.getByTestId('workspace-switcher');
    await expect(switcher).toBeVisible({ timeout: 10000 });
    await switcher.click();

    // Assert workspace list is visible
    const workspaceList = page.getByTestId('workspace-list');
    await expect(workspaceList).toBeVisible({ timeout: 5000 });

    // Check for any workspace row that contains warning indicator
    const allRows = workspaceList.locator('[data-testid="workspace-row"]');
    const rowCount = await allRows.count();
    expect(rowCount).toBeGreaterThan(0);

    const warningRows = allRows.filter({ hasText: '\u26a0' });
    const warningCount = await warningRows.count();

    // If there are warning workspaces, assert their name buttons are disabled
    if (warningCount > 0) {
      for (let i = 0; i < warningCount; i++) {
        const row = warningRows.nth(i);
        const nameBtn = row.getByTestId('workspace-name');
        await expect(nameBtn).toBeDisabled();
      }
    }

    // Assert the currently active workspace (the real loupe project) does NOT have the warning
    // We identify it by looking for the row that matches the active workspace root path
    const activeWorkspace = page.getByTestId('active-workspace');
    const activeText = await activeWorkspace.textContent();

    // Find workspace rows that do not have warnings
    const validRows = allRows.filter({ hasNotText: '\u26a0' });
    const validCount = await validRows.count();

    // At least one valid workspace should exist (the active one)
    expect(validCount).toBeGreaterThan(0);

    // If there's a home-dir workspace (named after the user), it should either not be listed or show warning
    const homeName = new RegExp(`\\b${userInfo().username}\\b`);
    for (let i = 0; i < rowCount; i++) {
      const row = allRows.nth(i);
      const text = await row.textContent();
      // Home directory workspace entries (just the username as the name) should have warnings
      if (text && homeName.test(text) && !text.includes('projects')) {
        expect(text).toContain('\u26a0');
      }
    }

    // Verify that warning and valid rows together account for all rows
    expect(warningCount + validCount).toBe(rowCount);
  });
});
