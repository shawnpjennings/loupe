import { test, expect } from '../fixtures';

/**
 * lo-1daq — The Lens/`view` panel came back tiny (a small box at x:0) after
 * being hidden and re-opened. Root cause: since lo-j4u3 the view panel's
 * visibility is route-derived, but usePanelLayout still filtered the grid layout
 * by the internal `visible` state. A stale `view:false` in localStorage (left
 * from before lo-j4u3, when view was a manual panel) dropped `view` from the
 * built layout while the route still rendered it, so react-grid-layout
 * auto-placed the child as a ~41px box. Fix: loadVisibility forces `view:true`
 * (its visibility is route-controlled), so the layout always carries a `view`
 * entry at its real geometry.
 *
 * We can't drive the RGL resize handle from Playwright (see lo-fln.spec.ts), so
 * this seeds the exact stale-visibility state via localStorage instead.
 */
test.describe('Lens panel keeps its size despite stale view:false [lo-1daq]', () => {
  test('a stale view:false visibility does not shrink the Lens panel', async ({ page }) => {
    // Seed the broken pre-fix state BEFORE the app boots.
    await page.addInitScript(() => {
      localStorage.setItem(
        'loupe-panel-visibility-v1',
        JSON.stringify({ beadList: true, beadDetail: true, canvas: true, view: false }),
      );
    });

    await page.goto('/list');
    const listView = page.getByTestId('list-view');
    await expect(listView).toBeVisible({ timeout: 20000 });

    // The grid item wrapping the Table must be a real panel, not the ~41px
    // auto-placed default the bug produced.
    const box = await listView.evaluate((el) => {
      const item = el.closest('.react-grid-item') as HTMLElement | null;
      const r = item?.getBoundingClientRect();
      return r ? { w: r.width, h: r.height } : null;
    });
    expect(box).not.toBeNull();
    expect(box!.w).toBeGreaterThan(400);
    expect(box!.h).toBeGreaterThan(200);
  });

  test('opening Lens from Capture, then hiding and reopening, keeps full size', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });

    const viewWidth = async () => {
      const lv = page.getByTestId('list-view');
      await expect(lv).toBeVisible({ timeout: 15000 });
      return lv.evaluate((el) => {
        const item = el.closest('.react-grid-item') as HTMLElement | null;
        return item?.getBoundingClientRect().width ?? 0;
      });
    };

    // Open the Table from Capture — the orphan-layout bug shrank it to ~minW here.
    await page.getByTestId('panel-toggle-table').click();
    expect(await viewWidth()).toBeGreaterThan(400);

    // Hide it, then reopen — must still be full size, not the tiny auto-placed box.
    await page.getByTestId('panel-toggle-table').click();
    await page.getByTestId('panel-toggle-table').click();
    expect(await viewWidth()).toBeGreaterThan(400);
  });
});
