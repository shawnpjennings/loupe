import { test, expect } from '../fixtures';

test.describe('Sidebar bead click [lo-dvy]', () => {
  test('clicking a bead card in sidebar opens bead editor', async ({ page }) => {
    await page.goto('/');

    // Wait for sidebar beads to load — scope to recent-issues container
    const sidebar = page.getByTestId('recent-issues');
    await expect(sidebar).toBeVisible({ timeout: 10000 });

    const firstIssue = sidebar.locator('[data-testid^="issue-"]').first();
    await expect(firstIssue).toBeVisible({ timeout: 15000 });

    // Click the bead title (not the ID copy button)
    const beadTitle = firstIssue.locator('span.text-xs.font-body');
    await beadTitle.click();

    // BeadEditor view should open
    const editor = page.getByTestId('bead-editor');
    await expect(editor).toBeVisible({ timeout: 5000 });
  });

  test('clicking bead ID copies without opening modal', async ({ page }) => {
    await page.goto('/');

    const sidebar = page.getByTestId('recent-issues');
    await expect(sidebar).toBeVisible({ timeout: 10000 });

    const firstIssue = sidebar.locator('[data-testid^="issue-"]').first();
    await expect(firstIssue).toBeVisible({ timeout: 15000 });

    // Click just the bead ID button (first button in the card)
    const idButton = firstIssue.locator('button[title^="Click to copy"]');
    await idButton.click();

    // Should show "Copied!" text
    await expect(idButton).toContainText('Copied!', { timeout: 3000 });

    // BeadEditor should NOT be open (stopPropagation prevents it)
    await expect(page.getByTestId('bead-editor')).not.toBeVisible();
  });
});
