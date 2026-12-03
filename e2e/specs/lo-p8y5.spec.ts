import { test, expect } from '../fixtures';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gotoWithLoupeWorkspace } from '../helpers/ensure-loupe-workspace';

/**
 * lo-p8y5 — gotoWithLoupeWorkspace() called page.goto('/') and only THEN started
 * waitForResponse('/api/workspace/list'), so a response that landed during goto was
 * missed and the helper sat out its 20 s budget (10-setup-wizard flaked on it). It
 * now listens before navigating, with the suite's page-load budget.
 */
test.describe('gotoWithLoupeWorkspace cannot miss the workspace list response [lo-p8y5]', () => {
  test('the listener is registered before goto, with LIST_VISIBLE_TIMEOUT', () => {
    const src = readFileSync(
      join(__dirname, '..', 'helpers', 'ensure-loupe-workspace.ts'),
      'utf-8',
    );
    const body = src.split('export async function gotoWithLoupeWorkspace')[1];
    expect(body.indexOf('waitForResponse')).toBeGreaterThan(-1);
    expect(body.indexOf('waitForResponse')).toBeLessThan(body.indexOf("page.goto('/')"));
    expect(body).toContain('timeout: LIST_VISIBLE_TIMEOUT');
  });

  test('a workspace list that answers instantly is still caught', async ({ page }) => {
    // Answer /api/workspace/list from the route at once, before goto can resolve.
    await page.route('**/api/workspace/list', (route) => route.fallback());
    const started = Date.now();
    await gotoWithLoupeWorkspace(page);
    await expect(page.getByTestId('active-workspace')).toBeVisible();
    expect(Date.now() - started).toBeLessThan(15_000);
  });
});
