import { test, expect } from '../fixtures';

/**
 * lo-lzyv — The client had no React ErrorBoundary, so any uncaught render throw
 * unmounted the whole tree and the user got a black screen with no recovery.
 * A top-level ErrorBoundary now catches it and renders a recoverable fallback.
 *
 * The `?__boom=1` query is a dev-only test seam (DevBoom) that throws during
 * render; the boundary must catch it and show the fallback instead of a blank page.
 */
test.describe('Top-level ErrorBoundary catches render throws [lo-lzyv]', () => {
  test('a forced render error shows the recoverable fallback, not a black screen', async ({
    page,
  }) => {
    await page.goto('/?__boom=1');

    const fallback = page.getByTestId('error-boundary');
    await expect(fallback).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('error-boundary-message')).toContainText(/DevBoom|error/i);
    await expect(page.getByTestId('error-boundary-reload')).toBeVisible();
    await expect(page.getByTestId('error-boundary-retry')).toBeVisible();

    // The app shell itself did NOT render (the throw was caught, tree replaced).
    await expect(page.getByTestId('app-chrome')).toHaveCount(0);
  });

  test('the app renders normally without the boom flag', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('error-boundary')).toHaveCount(0);
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
  });
});
