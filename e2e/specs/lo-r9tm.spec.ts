import { test, expect } from '../fixtures';

/**
 * lo-r9tm — the shared canvas was disconnected from bead view/edit: it never
 * cleared across bead navigation, and its Upload button in edit mode fed images
 * that Update silently dropped. Fix: the canvas clears on select/Back/Update, and
 * in view/edit mode it offers no upload (the detail-panel upload is the one path).
 */
test.describe('Canvas ↔ bead lifecycle [lo-r9tm]', () => {
  test('create mode offers the canvas upload button', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('upload-screenshot-canvas')).toBeVisible();
  });

  test('selecting a bead enters edit mode and hides the canvas upload path', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });

    // select the first bead in the sidebar → edit mode
    await page.locator('[data-testid^="bead-row-title-"]').first().click();
    // detail is now the editor (Back control appears), not the create form
    await expect(page.getByText('← Back')).toBeVisible({ timeout: 10000 });

    // the canvas no longer offers its own upload; it's view-only
    await expect(page.getByTestId('upload-screenshot-canvas')).toHaveCount(0);
    await expect(page.getByTestId('empty-state')).toContainText(
      'Click a screenshot to view it here',
    );
  });
});
