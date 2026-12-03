import { test, expect } from '../fixtures';

/**
 * lo-3evi — Switching views from the header (Capture/Table/Board) used to call
 * setViewingBeadId(null), closing whatever bead was open in BEAD Detail. The same
 * open-bead state must also survive panel show/hide toggles. This spec opens a bead
 * in Detail and asserts it stays open across every view switch and a panel toggle.
 */
test.describe('Open bead survives view switch + panel toggle [lo-3evi]', () => {
  test('view switches and panel toggles keep the bead open in Detail', async ({ page }) => {
    await page.goto('/');

    // Open the first bead from the sidebar in BEAD Detail.
    const sidebar = page.getByTestId('recent-issues');
    await expect(sidebar).toBeVisible({ timeout: 15000 });
    const firstIssue = sidebar.locator('[data-testid^="issue-"]').first();
    await expect(firstIssue).toBeVisible({ timeout: 15000 });
    await firstIssue.locator('span.text-xs.font-body').click();

    const editor = page.getByTestId('bead-editor');
    await expect(editor).toBeVisible({ timeout: 5000 });

    // Capture which bead is loaded so we can assert it's the SAME one after switching.
    const openedId = (await editor.innerText()).match(/lo-[a-z0-9]+/)?.[0];
    expect(openedId).toBeTruthy();

    const stillShowsBead = async () => {
      await expect(editor).toBeVisible();
      await expect(editor).toContainText(openedId!);
    };

    // Switch through every view — the bead must remain open each time.
    await page.getByTestId('nav-table').click();
    await expect(page).toHaveURL(/\/list$/);
    await stillShowsBead();

    await page.getByTestId('nav-kanban').click();
    await expect(page).toHaveURL(/\/kanban$/);
    await stillShowsBead();

    await page.getByTestId('nav-capture').click();
    await expect(page).toHaveURL(/\/$/);
    await stillShowsBead();

    // Toggling a different panel's visibility must not wipe the open bead.
    await page.getByTestId('panel-toggle-canvas').click(); // hide canvas
    await stillShowsBead();
    await page.getByTestId('panel-toggle-canvas').click(); // show canvas
    await stillShowsBead();
  });
});
