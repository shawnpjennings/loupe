import { test, expect } from '../fixtures';

/**
 * lo-ll4m — the DETAIL new-bead form used `mt-auto` on the Create Bead button,
 * which pushed it to the very bottom of the panel and left dead space between
 * "Upload Screenshot" and "Create Bead". The button now follows the content in
 * natural flow, so the gap is small.
 */
test.describe('Responsive detail panel — no dead space above Create Bead [lo-ll4m]', () => {
  test('Create Bead sits directly after the screenshots section', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });

    const create = page.getByTestId('create-bead');
    await expect(create).toBeVisible();

    // The bug was `mt-auto` on the Create Bead button, which shoved it to the
    // panel bottom and opened dead space above it. The fix removes that spacer so
    // the button follows the content in natural flow.
    await expect(create).not.toHaveClass(/\bmt-auto\b/);
  });
});
