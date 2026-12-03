import { test, expect } from '../fixtures';

test.describe('Workspace metadata [lo-rut]', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    // Wait for workspace switcher to load
    await expect(page.getByTestId('workspace-switcher')).toBeVisible();
    // Wait for active workspace to appear
    await expect(page.getByTestId('active-workspace')).toBeVisible({ timeout: 10_000 });
    // Open the workspace dropdown to reveal the list
    await page.getByTestId('active-workspace').click();
    await expect(page.getByTestId('workspace-list')).toBeVisible({ timeout: 5_000 });
  });

  test('workspace rows show open bead count and last-active time', async ({ page }) => {
    // The metadata loads lazily via /api/workspace/list/metadata
    // Wait for it to appear by looking for text matching "N open" in any workspace row
    const workspaceRow = page.getByTestId('workspace-row').first();

    // Wait for the metadata text to appear in any row (multiple workspaces match)
    await expect(page.locator('text=/\\d+ open/').first()).toBeVisible({ timeout: 20_000 });

    // Now verify the metadata elements
    const rowText = await workspaceRow.textContent();
    // The loupe workspace should show open count (it has many open beads)
    expect(rowText).toMatch(/\d+ open/);
    // And a relative time
    expect(rowText).toMatch(/ago|just now/);
  });

  test('invalid workspaces do not show metadata', async ({ page }) => {
    // Wait for metadata to possibly load
    await page.waitForTimeout(3000);
    // If there's an invalid workspace, it should show warning but no metadata
    const invalidWarnings = page.getByTestId('workspace-invalid-warning');
    const count = await invalidWarnings.count();
    if (count > 0) {
      // The parent row of the warning should not have open count text
      const row = invalidWarnings.first().locator('xpath=..');
      const rowText = await row.textContent();
      expect(rowText).not.toMatch(/\d+ open/);
    }
  });
});
