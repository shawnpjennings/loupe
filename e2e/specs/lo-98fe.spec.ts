import { test, expect } from '../fixtures';

/**
 * lo-98fe — the List panel's per-dimension ■/□ squares were inert
 * (colVis={{}}, onToggleCol no-op). They now drive real column visibility in
 * the List rows, persisted independently of the Table's column state.
 */
test.describe('List panel: column squares show/hide real columns [lo-98fe]', () => {
  test.beforeEach(async ({ page }) => {
    // Deterministic start: compact defaults, priority sort. Clear via evaluate
    // (NOT addInitScript, which re-runs on reload and would wipe the persisted
    // state the reload assertion below depends on).
    await page.goto('/');
    await expect(page.getByTestId('bead-sort')).toBeVisible({ timeout: 20000 });
    await page.evaluate(() => {
      localStorage.removeItem('loupe-list-colvis');
      localStorage.removeItem('loupe-bead-sort-dim');
      localStorage.removeItem('loupe-bead-sort-dir');
    });
    await page.reload();
    await expect(page.getByTestId('bead-sort')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('[data-testid^="issue-lo-"]').first()).toBeVisible({
      timeout: 20000,
    });
  });

  test('toggling a square adds/removes that column in the rows and persists across reload', async ({
    page,
  }) => {
    // Compact default: no status cells rendered.
    await expect(page.locator('[data-testid^="bead-col-status-"]')).toHaveCount(0);

    // Fill the STATUS square → status cells render in the rows.
    await page.getByTestId('bead-sort-glyph-status').click();
    await expect(page.getByTestId('bead-sort-glyph-status')).toHaveAttribute('data-state', 'shown');
    expect(await page.locator('[data-testid^="bead-col-status-"]').count()).toBeGreaterThan(0);

    // DATE too.
    await page.getByTestId('bead-sort-glyph-updated').click();
    expect(await page.locator('[data-testid^="bead-col-updated-"]').count()).toBeGreaterThan(0);

    // Persists across reload.
    await page.reload();
    await expect(page.locator('[data-testid^="issue-lo-"]').first()).toBeVisible({
      timeout: 20000,
    });
    expect(await page.locator('[data-testid^="bead-col-status-"]').count()).toBeGreaterThan(0);
    expect(await page.locator('[data-testid^="bead-col-updated-"]').count()).toBeGreaterThan(0);

    // Toggle back off → cells disappear (no dead clicks in either direction).
    await page.getByTestId('bead-sort-glyph-status').click();
    await expect(page.locator('[data-testid^="bead-col-status-"]')).toHaveCount(0);
    await page.getByTestId('bead-sort-glyph-updated').click();
    await expect(page.locator('[data-testid^="bead-col-updated-"]')).toHaveCount(0);
  });

  test('the List column state is independent of the Table', async ({ page }) => {
    // Show TYPE in the List.
    await page.getByTestId('bead-sort-glyph-type').click();
    expect(await page.locator('[data-testid^="bead-col-type-"]').count()).toBeGreaterThan(0);

    // Separate storage keys: the Table's key is untouched.
    const stores = await page.evaluate(() => ({
      list: localStorage.getItem('loupe-list-colvis'),
      table: localStorage.getItem('loupe-listview-colvis'),
    }));
    expect(stores.list).toContain('"type":true');
    expect(stores.table).toBeNull();

    // Table still renders all its default columns.
    await page.goto('/list');
    await expect(page.getByTestId('list-view')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('list-sort-glyph-status')).toHaveAttribute('data-state', 'shown');
  });

  test('the active sort column always renders even when its square was hidden', async ({
    page,
  }) => {
    // status starts hidden; make STATUS the sort → its column force-renders.
    await page.getByTestId('bead-sort-name-status').click();
    await expect(page.getByTestId('bead-sort-glyph-status')).toHaveAttribute(
      'data-state',
      /asc|desc/,
    );
    expect(await page.locator('[data-testid^="bead-col-status-"]').count()).toBeGreaterThan(0);
  });
});
