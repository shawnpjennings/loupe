import { test, expect } from '../fixtures';

/**
 * lo-08hh — The type picker showed only icons (name on hover). Now the selected
 * type renders as a "TYPE: <NAME>" heading above the icon grid and updates live
 * as a different type is chosen.
 */
test.describe('Selected issue type label [lo-08hh]', () => {
  test('label shows and updates with the selected type', async ({ page }) => {
    await page.goto('/');

    const label = page.getByTestId('type-selected-label');
    await expect(label).toBeVisible();
    await expect(label).toHaveText(/TYPE:\s*BUG/i);

    await page.getByTestId('type-task').click();
    await expect(label).toHaveText(/TYPE:\s*TASK/i);

    await page.getByTestId('type-feature').click();
    await expect(label).toHaveText(/TYPE:\s*FEATURE/i);

    await page.getByTestId('type-epic').click();
    await expect(label).toHaveText(/TYPE:\s*EPIC/i);
  });
});
