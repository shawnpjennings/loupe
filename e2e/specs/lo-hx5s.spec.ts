import { test, expect } from '../fixtures';

test.describe('lo-hx5s: Bead data and screenshots load correctly in editor', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    // Wait for sidebar issues to load
    await page
      .locator('[data-testid^="issue-lo-"]')
      .first()
      .waitFor({ state: 'visible', timeout: 10000 });
  });

  test('BeadEditor loads bead title and fields from description', async ({ page }) => {
    // Click on a bead row in the sidebar to open the editor
    // The div wrapping each bead has data-testid="issue-{id}" and onClick triggers editor
    const beadRow = page.getByTestId('issue-lo-ahuz');
    if (!(await beadRow.isVisible({ timeout: 5000 }).catch(() => false))) {
      // Fall back to any bead
      const anyRow = page.locator('[data-testid^="issue-lo-"]').first();
      await anyRow.click();
    } else {
      await beadRow.click();
    }

    // Wait for the bead editor to appear
    const editor = page.getByTestId('bead-editor');
    await expect(editor).toBeVisible({ timeout: 5000 });

    // Title should be populated (not empty)
    const titleInput = page.getByTestId('bead-editor-title');
    await expect(titleInput).toBeVisible();
    const titleValue = await titleInput.inputValue();
    expect(titleValue.length).toBeGreaterThan(0);

    // Bead ID should be visible
    const beadId = page.getByTestId('bead-editor-id');
    await expect(beadId).toBeVisible();
    await expect(beadId).toHaveText(/^lo-/);
  });

  test('BeadEditor shows screenshot in canvas when bead has images', async ({ page }) => {
    // Open lo-ahuz which has has-screenshot label
    const beadRow = page.getByTestId('issue-lo-ahuz');
    if (!(await beadRow.isVisible({ timeout: 5000 }).catch(() => false))) {
      test.skip();
      return;
    }
    await beadRow.click();

    // Wait for the editor to load (bd show can be slow on first call)
    const editor = page.getByTestId('bead-editor');
    await expect(editor).toBeVisible({ timeout: 15000 });

    // Wait for loading to finish — title input appears when loaded
    await expect(page.getByTestId('bead-editor-title')).toBeVisible({ timeout: 15000 });

    // Inspector layout: screenshot chips list in bead detail panel
    const screenshotRefs = page.locator(
      '[data-testid^="bead-editor-screenshot-"]:not([data-testid*="remove"])',
    );
    await expect(screenshotRefs.first()).toBeVisible({ timeout: 10000 });
  });
});
