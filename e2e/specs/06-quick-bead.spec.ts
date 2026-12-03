import { test, expect } from '../fixtures';

test.describe('Quick Bead (removed)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('Quick Bead is not available in the header', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Quick Bead' })).not.toBeVisible();
  });

  test('Ctrl+Shift+Q does not open a quick bead modal', async ({ page }) => {
    await page.keyboard.press('Control+Shift+q');
    await expect(page.getByTestId('quick-bead-modal')).not.toBeVisible();
  });
});
