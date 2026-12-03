import { test, expect } from '../fixtures';

/**
 * lo-9nh9 — acceptance-criteria toggle chips render a solid accent fill when
 * chosen (white in Chalk / mustard in Carbon), not a faint tint. CODE + BROWSER
 * default to on, so they show filled immediately; USER REQ / CUSTOM stay outline.
 */
test.describe('AC toggle chip fill [lo-9nh9]', () => {
  test('a chosen chip is a solid accent fill; an unchosen one is not', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });

    const code = page.getByTestId('ac-toggle-code');
    await expect(code).toBeVisible();
    // ensure CODE is chosen, then it must carry the solid-accent fill
    if ((await code.getAttribute('aria-pressed')) !== 'true') await code.click();
    await expect(code).toHaveClass(/bg-loupe-accent(?!\/)/);
    await expect(code).toHaveClass(/text-shell-inv/);

    // an unchosen chip does not carry the solid fill
    const custom = page.getByTestId('ac-toggle-custom');
    if ((await custom.getAttribute('aria-pressed')) === 'true') await custom.click();
    await expect(custom).not.toHaveClass(/bg-loupe-accent(?!\/)/);
  });
});
