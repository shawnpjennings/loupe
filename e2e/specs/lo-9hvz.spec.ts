import { test, expect } from '../fixtures';

test.describe('Related Beads & Screenshots chips [lo-9hvz]', () => {
  test('related beads input creates chips on Enter', async ({ page }) => {
    await page.goto('/');

    const titleInput = page.getByTestId('issue-title');
    await expect(titleInput).toBeVisible({ timeout: 10000 });

    // Find the related beads input
    const relatedInput = page.getByTestId('related-beads');
    await expect(relatedInput).toBeVisible();

    // Type a bead ID and press Enter
    await relatedInput.fill('lo-abc');
    await relatedInput.press('Enter');

    // Chip should appear with remove button
    const chip = page.getByText('lo-abc').first();
    await expect(chip).toBeVisible();

    const removeBtn = page.getByRole('button', { name: /Remove lo-abc/ });
    await expect(removeBtn).toBeVisible();

    // Add a second chip
    await relatedInput.fill('lo-def');
    await relatedInput.press('Enter');

    const chip2 = page.getByText('lo-def').first();
    await expect(chip2).toBeVisible();

    // Remove the first chip
    await removeBtn.click();
    await expect(page.getByRole('button', { name: /Remove lo-abc/ })).not.toBeVisible();

    // Second chip should still be there
    await expect(chip2).toBeVisible();
  });
});
