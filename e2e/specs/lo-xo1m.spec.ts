import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';

/**
 * lo-xo1m — clicking Focus while in the Mission view lit Focus and hid the
 * PANELS group but left the Mission board on screen (Focus was a separate flag
 * the Mission route ignored). Since lo-41lp every view is just a layout, so the
 * screen always matches the lit button. Walks all 6 transitions among Capture,
 * Focus and Mission. Read-only.
 */
const BUTTON = { capture: 'nav-capture', focus: 'focus-toggle', mission: 'nav-mission' } as const;
const PANELS: Record<keyof typeof BUTTON, string[]> = {
  capture: ['beadDetail', 'beadList', 'canvas'],
  focus: ['canvas'],
  mission: ['mission'],
};

function visiblePanels(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-panel-id]')]
      .filter((el) => el.getBoundingClientRect().width > 0)
      .map((el) => el.getAttribute('data-panel-id') ?? '')
      .sort(),
  );
}

test.describe('Capture / Focus / Mission always match the lit button [lo-xo1m]', () => {
  test('all six transitions render the pressed view', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.goto('/');
    await expect(page.getByTestId('view-nav-group')).toBeVisible({ timeout: 20000 });

    const views = Object.keys(BUTTON) as (keyof typeof BUTTON)[];
    let checked = 0;
    for (const from of views) {
      for (const to of views) {
        if (from === to) continue;
        await page.getByTestId(BUTTON[from]).click();
        await page.getByTestId(BUTTON[to]).click();
        await expect.poll(() => visiblePanels(page)).toEqual(PANELS[to]);
        await expect(page.getByTestId(BUTTON[to])).toHaveAttribute('aria-pressed', 'true');
        for (const other of views.filter((v) => v !== to)) {
          await expect(page.getByTestId(BUTTON[other])).toHaveAttribute('aria-pressed', 'false');
        }
        checked++;
      }
    }
    expect(checked).toBe(6);
  });

  test('Focus from Mission leaves the Mission board (the reported case)', async ({ page }) => {
    await page.goto('/mission');
    await expect(page.getByTestId('mission-control')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('focus-toggle').click();
    await expect(page.getByTestId('mission-control')).toHaveCount(0);
    await expect(page).toHaveURL(/\/focus$/);
    await expect.poll(() => visiblePanels(page)).toEqual(['canvas']);
  });
});
