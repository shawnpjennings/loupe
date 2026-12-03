import { test, expect } from '../fixtures';
import { resetShellStorage } from '../helpers/reset-shell-storage';

/**
 * lo-ayj8 — "Move label examples to inside field".
 *
 * Before: the example labels rendered in a block UNDERNEATH the labels input.
 * After: the examples live inside the field as grey placeholder text, matching
 * the Related Beads (BeadChips) pattern — `placeholder="e.g. ui, mobile, …"` —
 * with no separate suggestion row below the field.
 */
test.describe('Label examples render inside the field as placeholder text [lo-ayj8]', () => {
  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
  });

  test('the label input carries example placeholder text, like Related Beads', async ({ page }) => {
    const labelInput = page.getByTestId('label-chips').getByTestId('label-input');
    await expect(labelInput).toBeVisible();
    // Examples are inside the field as an "e.g. …" placeholder.
    await expect(labelInput).toHaveAttribute('placeholder', /e\.g\..*\bui\b/i);

    // Same idiom as the Related Beads field this was modelled on.
    const relatedInput = page.getByTestId('related-beads');
    await expect(relatedInput).toHaveAttribute('placeholder', /^e\.g\./i);
  });

  test('the old "examples underneath" suggestion row is gone', async ({ page }) => {
    // The previous design rendered clickable +ui/+mobile suggestion buttons
    // below the field; none should remain anywhere on the page.
    await expect(page.locator('[data-testid^="suggest-label-"]')).toHaveCount(0);
  });

  test('typing a label still adds a chip inside the field', async ({ page }) => {
    const field = page.getByTestId('label-chips');
    const input = field.getByTestId('label-input');
    await input.fill('mobile');
    await input.press('Enter');
    await expect(field.getByTestId('label-chip-mobile')).toBeVisible();
  });
});
