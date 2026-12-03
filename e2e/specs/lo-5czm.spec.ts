import { test, expect } from '../fixtures';

/**
 * lo-5czm — the List panel's epic group header showed a redundant "epic" word
 * badge (9px / weight 400) and never surfaced the epic's own bead ID. It now
 * shows the epic's ID (the parent of the children below) at 11px / weight 700.
 * The shield icon still conveys the "epic" type, so the word is redundant.
 */
test.describe('Epic header shows the epic bead ID [lo-5czm]', () => {
  test('epic group header renders the epic ID, larger + bolder, not the word "epic"', async ({
    page,
  }) => {
    await page.goto('/');
    const sortRow = page.getByTestId('bead-sort');
    await expect(sortRow).toBeVisible({ timeout: 20000 });

    // group by epic
    await sortRow.getByText('EPIC', { exact: true }).click();

    const header = page.locator('[data-testid^="epic-header-"]').first();
    await expect(header).toBeVisible({ timeout: 10000 });

    const idSpan = header.locator('[data-testid^="epic-id-"]');
    await expect(idSpan).toHaveCount(1);

    // shows a real bead ID (lo-…), not the word "epic"
    await expect(idSpan).toHaveText(/^lo-/i);

    // 11px / weight 700 (was 9px / 400)
    const style = await idSpan.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { fontSize: cs.fontSize, fontWeight: cs.fontWeight };
    });
    expect(style.fontSize).toBe('11px');
    expect(style.fontWeight).toBe('700');

    // the standalone "epic" word badge is gone
    await expect(header.getByText('epic', { exact: true })).toHaveCount(0);
  });
});
