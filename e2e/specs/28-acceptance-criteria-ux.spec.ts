import { test, expect } from '../fixtures';

/**
 * AC UX [lo-l4f, legacy-d960] — updated for the structured AcceptanceCriteriaBuilder
 * (lo-9skm). The single `acceptance-criteria` textarea was replaced by toggle chips
 * (ac-toggle-{code,browser,userreq,custom}) that reveal per-category inputs
 * (ac-input-*). CODE + BROWSER are enabled by default with the standard detail text.
 * (stale testid migration: lo-0us5)
 */
test.describe('Acceptance Criteria UX [lo-l4f, legacy-d960]', () => {
  test('AC builder defaults to CODE + BROWSER enabled with PASS detail text', async ({ page }) => {
    await page.goto('/');

    const form = page.getByTestId('issue-form');
    await expect(form).toBeVisible({ timeout: 10000 });

    // Builder is always present (not type-gated).
    await expect(page.getByTestId('ac-builder')).toBeVisible();

    // CODE + BROWSER toggles are on by default; USER REQ + CUSTOM are off.
    await expect(page.getByTestId('ac-toggle-code')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('ac-toggle-browser')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('ac-toggle-userreq')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('ac-toggle-custom')).toHaveAttribute('aria-pressed', 'false');

    // Their inputs render with the standard PASS detail (serializes to
    // "- [ ] CODE PASS — agent must test using code", etc.).
    await expect(page.getByTestId('ac-input-code')).toHaveValue('agent must test using code');
    await expect(page.getByTestId('ac-input-browser')).toHaveValue('agent must test using browser');
  });

  test('user can edit AC freely — drop defaults, add custom criteria', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('ac-builder')).toBeVisible({ timeout: 10000 });

    // Toggle the CODE + BROWSER defaults off; their inputs disappear.
    await page.getByTestId('ac-toggle-code').click();
    await page.getByTestId('ac-toggle-browser').click();
    await expect(page.getByTestId('ac-input-code')).toHaveCount(0);
    await expect(page.getByTestId('ac-input-browser')).toHaveCount(0);

    // Enable CUSTOM and author free-form criteria.
    await page.getByTestId('ac-toggle-custom').click();
    const custom = page.getByTestId('ac-input-custom');
    await expect(custom).toBeVisible();
    await custom.fill('DESKTOP PASS — verify on macOS\nUSER REQUIRED — a reviewer must approve');
    await expect(custom).toHaveValue(
      'DESKTOP PASS — verify on macOS\nUSER REQUIRED — a reviewer must approve',
    );
  });

  test('AC builder is the source of truth (no legacy verification checkboxes)', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 10000 });

    // The old templated verify-checkboxes UI is gone.
    await expect(page.getByTestId('verify-checkboxes')).toHaveCount(0);
    await expect(page.getByTestId('verify-code')).toHaveCount(0);
    await expect(page.getByTestId('verify-browser')).toHaveCount(0);

    // The structured builder is what authors acceptance_criteria.
    await expect(page.getByTestId('ac-builder')).toBeVisible();
  });
});
