import { test, expect } from '../fixtures';

/**
 * lo-pad1 — The bead-list "By Epic" view had no scroll container (only the
 * "By Status" view self-scrolled per section), so a long epic tree overflowed
 * the panel with no way to scroll. The RecentIssues wrapper now provides a
 * scroll context for all view modes.
 */
test.describe('Bead list By Epic scrolls [lo-pad1]', () => {
  test('By Epic view sits in a scrollable container', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('recent-issues')).toBeVisible({ timeout: 15000 });

    await page.getByTestId('bead-sort-name-epic').click();
    await expect(page.getByTestId('by-epic-view')).toBeVisible();

    const scroll = page.getByTestId('bead-list-scroll');
    await expect(scroll).toBeVisible();
    await expect(async () => {
      const overflowY = await scroll.evaluate((el) => getComputedStyle(el).overflowY);
      expect(overflowY).toBe('auto');
    }).toPass();

    // If the content overflows, the container actually scrolls.
    const canScroll = await scroll.evaluate((el) => el.scrollHeight > el.clientHeight);
    if (canScroll) {
      await scroll.evaluate((el) => {
        el.scrollTop = 40;
      });
      expect(await scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    }
  });
});
