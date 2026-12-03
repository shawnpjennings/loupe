import type { Route } from '@playwright/test';
import { test, expect } from '../fixtures';
import { pasteColoredImage } from '../helpers/paste-image';

/**
 * lo-ru51 — "Save Images" (and Ctrl+S / command palette) flattened only the
 * ACTIVE canvas slot despite the plural label; other unsaved slots were only
 * saved at Create (lo-eg78). They now save every unsaved slot, and never
 * re-save one that is already saved. Image saves are intercepted (nothing is
 * written to docs/ticket_images); every other write is aborted.
 */
test('Save Images saves every unsaved slot once; a second save adds nothing [lo-ru51]', async ({
  page,
}) => {
  const saves: string[] = [];
  await page.route('**/api/**', (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (req.method() === 'GET') return route.continue();
    if (req.method() === 'POST' && path === '/api/images') {
      const n = saves.push(path);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          path: `docs/ticket_images/lo-ru51-fake-${n}.png`,
          markdownLink: `![lo-ru51-fake-${n}.png](docs/ticket_images/lo-ru51-fake-${n}.png)`,
        }),
      });
    }
    return route.abort();
  });

  await page.goto('/');
  await pasteColoredImage(page, '#aa3300');
  await pasteColoredImage(page, '#0033aa'); // two unsaved slots; the 2nd is active

  await page.getByTestId('save-images').click();
  await expect.poll(() => saves.length).toBe(2);
  await expect(page.getByTestId('screenshot-chip-0')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('screenshot-chip-1')).toBeVisible();

  // Both slots are now saved — Ctrl+S must not save either again.
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(1_500);
  expect(saves.length).toBe(2);
  await expect(page.getByTestId('screenshot-chip-2')).toHaveCount(0);
});
