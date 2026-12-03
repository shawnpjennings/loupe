import { test, expect } from '../fixtures';

/**
 * lo-2qq7 — Table view did not scroll (Mission/Kanban did).
 *
 * Root cause: ListView's root used `flex-1` inside the ViewPanel wrapper, which
 * is `display:block` — so `flex-1`/`min-h-0` did nothing and the root grew to
 * full content height, getting clipped (not scrolled) by the bounded panel.
 * Kanban/Mission roots use `h-full`; ListView now matches. This spec asserts the
 * scroll container is genuinely bounded + scrollable (the bug had
 * clientHeight === scrollHeight, so it could not scroll).
 */
test.describe('Table view scrolls when rows overflow [lo-2qq7]', () => {
  test('the status-mode table container overflows and scrolls', async ({ page }) => {
    // Warm up via the capture view so the workspace (switched async by
    // start-dev.sh) is ready before we open the table.
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });

    await page.goto('/list');
    await expect(page.getByTestId('list-view')).toBeVisible({ timeout: 20000 });

    // Flat table is the default sort (priority); EPIC is the only grouped sort.
    await expect(page.getByTestId('list-table')).toBeVisible();
    // Wait for rows to populate (async load) before measuring scroll.
    await expect(page.locator('[data-testid^="list-row-"]').first()).toBeVisible({
      timeout: 15000,
    });

    const metrics = await page.evaluate(() => {
      const table = document.querySelector('[data-testid="list-table"]');
      const el = table?.parentElement as HTMLElement | null;
      if (!el) return null;
      const before = el.scrollTop;
      el.scrollTop = 99999;
      const after = el.scrollTop;
      el.scrollTop = before;
      return {
        rows: document.querySelectorAll('[data-testid^="list-row-"]').length,
        clientH: el.clientHeight,
        scrollH: el.scrollHeight,
        scrolledTo: after,
      };
    });

    expect(metrics).not.toBeNull();
    // Enough rows to overflow the bounded container.
    expect(metrics!.rows).toBeGreaterThan(10);
    // Bounded: the container is far shorter than its content (the bug had these equal).
    expect(metrics!.scrollH).toBeGreaterThan(metrics!.clientH + 50);
    // And it actually scrolled (clipped containers can't move scrollTop).
    expect(metrics!.scrolledTo).toBeGreaterThan(0);
  });
});
