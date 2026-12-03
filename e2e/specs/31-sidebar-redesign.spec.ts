import { test, expect } from '../fixtures';

test.describe('Sidebar redesign [lo-670] [lo-6qb]', () => {
  test('header workspace selector: clicking the name toggles the menu with actions and list [lo-2yj6]', async ({
    page,
  }) => {
    await page.goto('/');

    const switcher = page.getByTestId('workspace-switcher');
    await expect(switcher).toBeVisible({ timeout: 10000 });

    // Active workspace should be a button with large yellow uppercase text
    const activeWs = page.getByTestId('active-workspace');
    await expect(activeWs).toBeVisible({ timeout: 10000 });

    // Should have the dropdown toggle arrow
    const toggle = page.getByTestId('workspace-dropdown-toggle');
    await expect(toggle).toBeVisible();

    // The menu (list + Setup / Scan / Browse) is closed by default (lo-2yj6).
    await expect(page.getByTestId('workspace-menu')).not.toBeVisible();
    await expect(page.getByTestId('setup-toggle')).not.toBeVisible();

    // Clicking the workspace name opens it: actions, the all-tabs note, the list.
    await activeWs.click();
    await expect(page.getByTestId('workspace-menu')).toBeVisible();
    await expect(page.getByTestId('setup-toggle')).toBeVisible();
    await expect(page.getByTestId('bulk-scan-toggle')).toBeVisible();
    await expect(page.getByTestId('scan-toggle')).toBeVisible();
    await expect(page.getByTestId('workspace-switch-note')).toContainText('every open Loupe tab');
    await expect(page.getByTestId('workspace-list')).toBeVisible();

    // Clicking again closes it.
    await activeWs.click();
    await expect(page.getByTestId('workspace-menu')).not.toBeVisible();
  });

  test('four status accordion sections visible with counts', async ({ page }) => {
    await page.goto('/');

    const sidebar = page.getByTestId('recent-issues');
    await expect(sidebar).toBeVisible({ timeout: 10000 });

    // The sidebar accordion is now dimension-driven (lo-xwj0); selecting the STATUS
    // sort groups beads into the open/in_progress/blocked/closed sections this test
    // asserts on. (Default grouping is PRIORITY.)
    await page.getByTestId('bead-sort-name-status').click();

    // Wait for issues to load — the status accordion should appear
    const accordion = page.getByTestId('bead-accordion');
    await expect(accordion).toBeVisible({ timeout: 15000 });

    // All four status sections should be present
    for (const status of ['open', 'in_progress', 'closed', 'blocked']) {
      const section = page.getByTestId(`bead-section-${status}`);
      await expect(section).toBeVisible();

      // Each section should have a count badge
      const count = page.getByTestId(`bead-section-count-${status}`);
      await expect(count).toBeVisible();
      // Count should be a number (including 0)
      const countText = await count.textContent();
      expect(countText).toMatch(/^\d+$/);
    }
  });

  test('clicking a status section expands it to show beads', async ({ page }) => {
    await page.goto('/');

    const sidebar = page.getByTestId('recent-issues');
    await expect(sidebar).toBeVisible({ timeout: 10000 });

    // Group by STATUS so the open/in_progress/blocked/closed sections exist (lo-xwj0).
    await page.getByTestId('bead-sort-name-status').click();

    // Wait for accordion to appear
    const accordion = page.getByTestId('bead-accordion');
    await expect(accordion).toBeVisible({ timeout: 15000 });

    // Find a section that has beads (open is expanded by default with beads)
    // First check if open section has any beads visible
    const openSection = page.getByTestId('bead-section-open');
    await expect(openSection).toBeVisible();

    const openCount = page.getByTestId('bead-section-count-open');
    const countText = await openCount.textContent();
    const count = parseInt(countText || '0', 10);

    if (count > 0) {
      // Open section is expanded by default — should show bead items
      const firstIssue = openSection.locator('[data-testid^="issue-"]').first();
      await expect(firstIssue).toBeVisible({ timeout: 5000 });

      // Collapse it
      await page.getByTestId('bead-section-toggle-open').click();
      await expect(firstIssue).not.toBeVisible();

      // Re-expand it
      await page.getByTestId('bead-section-toggle-open').click();
      await expect(firstIssue).toBeVisible({ timeout: 3000 });
    } else {
      // If open has 0, try toggling a section that might have items
      // Just verify the toggle mechanism works — collapse the open section
      await page.getByTestId('bead-section-toggle-open').click();
      // Section header should still be visible even when collapsed
      await expect(openSection).toBeVisible();
    }
  });

  test('clicking a bead in expanded section opens bead editor', async ({ page }) => {
    await page.goto('/');

    const sidebar = page.getByTestId('recent-issues');
    await expect(sidebar).toBeVisible({ timeout: 10000 });

    // Group by STATUS for a deterministic accordion (the sort dimension persists
    // across specs; EPIC/flat dims render no accordion). (lo-xwj0)
    await page.getByTestId('bead-sort-name-status').click();

    // Wait for the accordion
    const accordion = page.getByTestId('bead-accordion');
    await expect(accordion).toBeVisible({ timeout: 15000 });

    // Find first visible bead in any expanded section
    const firstIssue = accordion.locator('[data-testid^="issue-"]').first();
    await expect(firstIssue).toBeVisible({ timeout: 15000 });

    // Click the bead title text (not the ID copy button)
    const beadTitle = firstIssue.locator('[data-testid^="bead-row-title-"]');
    await beadTitle.click();

    // BeadEditor view should appear
    const editor = page.getByTestId('bead-editor');
    await expect(editor).toBeVisible({ timeout: 10000 });
  });
});
