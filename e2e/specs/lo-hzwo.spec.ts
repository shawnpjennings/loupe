import { test, expect } from '../fixtures';

/**
 * lo-hzwo — extensions that rewrite text nodes (Google Translate, Grammarly, …)
 * mutate the DOM under React and cause "removeChild is not a child" crashes.
 * The page now declares translate="no" + a notranslate meta so Google-Translate-
 * style mutation is disabled at the source.
 */
test.describe('Translate guard against extension DOM mutation [lo-hzwo]', () => {
  test('served page declares translate=no and a notranslate meta', async ({ page }) => {
    await page.goto('/');
    // app still renders normally
    await expect(page.getByTestId('app-chrome')).toBeVisible({ timeout: 20000 });

    await expect(page.locator('html')).toHaveAttribute('translate', 'no');
    await expect(page.locator('meta[name="google"]')).toHaveAttribute('content', 'notranslate');
  });
});
