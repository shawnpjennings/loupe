import { test, expect } from '../fixtures';

test('lo-mg0: app loads successfully', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/Loupe/i);
});
