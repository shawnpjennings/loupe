import { test, expect } from '../fixtures';

/**
 * lo-cp5m — "Epic Shield". In the bead-list panel's By Epic view, the epic
 * group header used a plain ▾/▸ arrow to expand/collapse. Replaced it with the
 * EPIC type icon (tabler-shield-half), accent-coloured when open / muted when
 * collapsed, so it doubles as the epic marker and the expand affordance.
 */
test.describe('Epic group header uses the shield icon [lo-cp5m]', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
    // Switch the sidebar bead-list to By Epic.
    await page.locator('[data-testid="recent-issues"] [data-testid="bead-sort-name-epic"]').click();
    await expect(page.getByTestId('by-epic-view')).toBeVisible({ timeout: 15000 });
  });

  test('shield icon replaces the arrow on the epic header', async ({ page }) => {
    const firstHeader = page.locator('[data-testid^="epic-header-"]').first();
    await expect(firstHeader).toBeVisible({ timeout: 15000 });

    // The shield wrapper + its svg are present…
    const shield = firstHeader.locator('[data-testid^="epic-shield-"]');
    await expect(shield).toBeVisible();
    await expect(shield.locator('svg')).toHaveCount(1);

    // …and the old ▾/▸ arrow glyph is gone.
    await expect(firstHeader).not.toContainText('▾');
    await expect(firstHeader).not.toContainText('▸');
  });

  test('clicking the header still toggles expand/collapse', async ({ page }) => {
    const firstHeader = page.locator('[data-testid^="epic-header-"]').first();
    await expect(firstHeader).toBeVisible({ timeout: 15000 });

    const initial = await firstHeader.getAttribute('aria-expanded');
    await firstHeader.click();
    const toggled = await firstHeader.getAttribute('aria-expanded');
    expect(toggled).not.toBe(initial);
  });
});
