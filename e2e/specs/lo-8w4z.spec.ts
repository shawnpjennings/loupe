import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../fixtures';

/**
 * lo-8w4z — .env.example listed LOUPE_SCREENSHOT_DIR, but no code reads it
 * (screenshot dir is configured via .loupe.json only). The misleading line was
 * removed; the app must still start with the cleaned .env.
 */
test.describe('.env.example has no unused LOUPE_SCREENSHOT_DIR [lo-8w4z]', () => {
  test('the misleading env var is gone and the app still starts', async ({ page }) => {
    // __dirname = e2e/specs → repo root is two up
    const envExample = readFileSync(join(__dirname, '..', '..', '.env.example'), 'utf8');
    expect(envExample).not.toMatch(/^\s*LOUPE_SCREENSHOT_DIR=/m);

    // app still boots with the cleaned env
    await page.goto('/');
    await expect(page.getByTestId('app-chrome')).toBeVisible({ timeout: 20000 });
    const res = await page.request.get('/api/workspace');
    expect(res.ok()).toBeTruthy();
  });
});
