import { test, expect } from '../fixtures';

test.describe('Logo and title link [lo-4tk]', () => {
  test('logo click with unsaved work shows confirmation dialog', async ({ page }) => {
    await page.goto('/');

    const titleInput = page.getByTestId('issue-title');
    await expect(titleInput).toBeVisible({ timeout: 10000 });

    // Type a title to create unsaved work
    await titleInput.fill('unsaved work test');

    // Click the logo
    const logo = page.getByTestId('logo-home');
    await logo.click();

    // Confirmation dialog should appear
    const dialog = page.getByTestId('leave-confirm-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Are you sure you want to leave?');

    // Click Stay — dialog dismisses, form preserved
    await page.getByTestId('leave-confirm-stay').click();
    await expect(dialog).not.toBeVisible();
    await expect(titleInput).toHaveValue('unsaved work test');

    // Click logo again and this time click Leave
    await logo.click();
    await expect(page.getByTestId('leave-confirm-dialog')).toBeVisible();
    await page.getByTestId('leave-confirm-leave').click();

    // Form should be cleared
    const freshTitle = page.getByTestId('issue-title');
    await expect(freshTitle).toHaveValue('');
  });

  test('logo click without unsaved work navigates without dialog', async ({ page }) => {
    await page.goto('/');

    const titleInput = page.getByTestId('issue-title');
    await expect(titleInput).toBeVisible({ timeout: 10000 });

    // Click logo with no unsaved work — should not show dialog
    const logo = page.getByTestId('logo-home');
    await logo.click();

    // Short wait to confirm dialog does NOT appear
    await page.waitForTimeout(500);
    await expect(page.getByTestId('leave-confirm-dialog')).not.toBeVisible();
  });
});
