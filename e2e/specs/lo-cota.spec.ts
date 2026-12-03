import { test, expect } from '../fixtures';

/**
 * lo-cota — SortOptionsRow ignored `noColumn`, so the EPIC dimension (a
 * grouping with no column) rendered a ■/□ visibility toggle that changed
 * nothing — a dead click. EPIC now shows no square at rest and only the
 * ▲/▼ direction glyph while it is the active sort. Real column squares are
 * unaffected. Writes are aborted (sort state is localStorage only).
 */
for (const { name, path, row } of [
  { name: 'List (sidebar)', path: '/', row: 'bead-sort' },
  { name: 'Table', path: '/list', row: 'list-sort' },
]) {
  test(`${name} sort row: EPIC has no inert square; real squares still toggle [lo-cota]`, async ({
    page,
  }) => {
    await page.route('**/api/**', (r) =>
      r.request().method() === 'GET' ? r.continue() : r.abort(),
    );
    await page.goto(path);
    await expect(page.getByTestId(row)).toBeVisible({ timeout: 30_000 });
    const glyph = (k: string) => page.getByTestId(`${row}-glyph-${k}`);

    await expect(glyph('epic')).toHaveCount(0);

    const before = await glyph('type').getAttribute('data-state');
    await glyph('type').click();
    await expect(glyph('type')).not.toHaveAttribute('data-state', before ?? '');
    await glyph('type').click(); // restore

    await page.getByTestId(`${row}-name-epic`).click();
    await expect(glyph('epic')).toHaveAttribute('data-state', 'asc');
    await glyph('epic').click();
    await expect(glyph('epic')).toHaveAttribute('data-state', 'desc');

    await page.getByTestId(`${row}-name-priority`).click();
    await expect(glyph('epic')).toHaveCount(0);
  });
}
