import { test, expect } from '../fixtures';
import { ALT_WS_NAME, setupAltWorkspace, teardownAltWorkspace } from '../helpers/alt-workspace';
import { ALT_WS_ROOT, doltServersUnder } from '../helpers/setup-test-dolt';

/**
 * Switching to a second workspace starts its Dolt server and loads its beads.
 * The second workspace is a throwaway one the spec creates (lo-12tt); it used
 * to be a real sibling workspace, which only exists on some machines.
 */
test.describe('Multi-workspace Dolt auto-start', () => {
  test.describe.configure({ timeout: 90_000 });

  // Its Dolt server is stopped after setup, so the first switch has to start it.
  test.beforeAll(async () => {
    await setupAltWorkspace({ stopDolt: true });
  });

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    // Wait for initial workspace to load
    await expect(page.getByTestId('active-workspace')).toBeVisible({ timeout: 5000 });
  });

  // These tests deliberately end on the alt workspace. Restore loupe (and remove
  // the alt workspace) so later specs sharing one server aren't poisoned.
  test.afterAll(async () => {
    await teardownAltWorkspace();
  });

  test('switching to a second workspace loads its issues', async ({ page }) => {
    // Open workspace dropdown
    await page.getByTestId('active-workspace').click();

    // Click the alt workspace (scoped to workspace-list to avoid ambiguity)
    const altBtn = page.getByTestId('workspace-list').getByRole('button', { name: ALT_WS_NAME });
    await expect(altBtn).toBeVisible({ timeout: 5000 });
    await altBtn.click();

    // Wait for workspace to switch — active workspace should now name the alt workspace
    // This first switch starts the workspace's Dolt server cold, so allow 30 s.
    await expect(page.getByTestId('active-workspace')).toContainText(ALT_WS_NAME, {
      timeout: 30000,
    });

    // Wait for issues to load (Dolt auto-start may take a few seconds)
    const recentIssues = page.getByTestId('recent-issues');
    await expect(recentIssues).toBeVisible({ timeout: 10000 });

    // The alt workspace has its seeded bead — we should see it, not an error
    await expect(
      page.locator('[data-testid="recent-issues"] [data-testid^="bead-"]').first(),
    ).toBeVisible({ timeout: 15000 });

    // Should NOT show the "Dolt server unreachable" error
    await expect(page.locator('text=Dolt server unreachable')).not.toBeVisible();
    await expect(page.locator('text=connection refused')).not.toBeVisible();

    // The switch started the workspace's Dolt server (it was stopped after setup).
    expect(doltServersUnder(ALT_WS_ROOT).length).toBeGreaterThanOrEqual(1);
  });

  test('switching back to loupe after visiting a second workspace still works', async ({
    page,
  }) => {
    // Switch to the alt workspace first
    await page.getByTestId('active-workspace').click();
    await expect(page.getByTestId('workspace-list')).toBeVisible({ timeout: 5000 });
    await page.getByTestId('workspace-list').getByRole('button', { name: ALT_WS_NAME }).click();
    await expect(page.getByTestId('active-workspace')).toContainText(ALT_WS_NAME, {
      timeout: 10000,
    });

    // Wait for issues to load
    await expect(
      page.locator('[data-testid="recent-issues"] [data-testid^="bead-"]').first(),
    ).toBeVisible({ timeout: 15000 });

    // Now switch back to loupe — click active workspace to open dropdown
    await page.getByTestId('active-workspace').click();
    // The dropdown may be open or closed — toggle until we see workspace-list
    const wsList = page.getByTestId('workspace-list');
    if (!(await wsList.isVisible())) {
      await page.getByTestId('active-workspace').click();
    }
    await expect(wsList).toBeVisible({ timeout: 5000 });
    await wsList.getByRole('button', { name: 'loupe' }).first().click();
    // The suite's own workspace (lo-od5g) gets its Dolt from bd, which may start it cold
    // on this switch, like the first switch above: allow 30 s.
    await expect(page.getByTestId('active-workspace')).toContainText('loupe', { timeout: 30000 });

    // Loupe should load its issues
    await expect(
      page.locator('[data-testid="recent-issues"] [data-testid^="bead-"]').first(),
    ).toBeVisible({ timeout: 15000 });

    // Should NOT show errors
    await expect(page.locator('text=Dolt server unreachable')).not.toBeVisible();
  });

  test('no Dolt server unreachable error after switching workspaces', async ({ page }) => {
    // Switch to the alt workspace
    await page.getByTestId('active-workspace').click();
    await expect(page.getByTestId('workspace-list')).toBeVisible({ timeout: 5000 });
    await page.getByTestId('workspace-list').getByRole('button', { name: ALT_WS_NAME }).click();
    await expect(page.getByTestId('active-workspace')).toContainText(ALT_WS_NAME, {
      timeout: 10000,
    });

    // Wait for issues to load
    await page.waitForTimeout(3000);

    // The critical assertion: no "Dolt server unreachable" or "connection refused" errors
    await expect(page.locator('text=Dolt server unreachable')).not.toBeVisible();
    await expect(page.locator('text=connection refused')).not.toBeVisible();
  });
});
