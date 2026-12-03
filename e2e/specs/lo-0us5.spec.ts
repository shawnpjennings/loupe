import { test, expect } from '../fixtures';

/**
 * lo-0us5 — guard the AC-builder migration. lo-9skm replaced the single
 * `acceptance-criteria` textarea with a structured builder, but four specs kept
 * asserting the removed testid (03-issue-form, 04-create-bead, 28-acceptance-
 * criteria-ux, legacy-d960). This spec pins the post-migration contract so the
 * dead testid can't silently come back and the builder defaults stay stable.
 */
test.describe('AC builder migration guard [lo-0us5]', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
  });

  test('the removed acceptance-criteria textarea is gone, structured builder is present', async ({
    page,
  }) => {
    await expect(page.getByTestId('acceptance-criteria')).toHaveCount(0);
    await expect(page.getByTestId('ac-builder')).toBeVisible();
    // The four category toggles exist.
    await expect(page.getByTestId('ac-toggle-code')).toBeVisible();
    await expect(page.getByTestId('ac-toggle-browser')).toBeVisible();
    await expect(page.getByTestId('ac-toggle-userreq')).toBeVisible();
    await expect(page.getByTestId('ac-toggle-custom')).toBeVisible();
  });

  test('defaults: CODE + BROWSER enabled with the standard PASS detail', async ({ page }) => {
    await expect(page.getByTestId('ac-toggle-code')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('ac-toggle-browser')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('ac-toggle-userreq')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('ac-toggle-custom')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('ac-input-code')).toHaveValue('agent must test using code');
    await expect(page.getByTestId('ac-input-browser')).toHaveValue('agent must test using browser');
  });
});
