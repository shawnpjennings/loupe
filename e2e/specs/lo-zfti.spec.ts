import { test, expect } from '../fixtures';

/**
 * lo-zfti — panels could resize from the sides, bottom, and bottom corners
 * only. A top-edge ('n') handle now exists: a thin strip layered ABOVE the
 * drag header (z > 100) so the very top edge resizes while the rest of the
 * header still drags. Top corners stay the drag zone (lo-u8q2).
 *
 * NOTE: react-grid-layout resize is not drivable with synthetic Playwright
 * input (see lo-fln.spec.ts) — this spec verifies the handle is wired (RGL only
 * renders handles passed via resizeHandles) and its affordance, not the drag.
 */
test.describe('Panels resize from the top edge [lo-zfti]', () => {
  test('every grid panel has a top resize handle above the drag header', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('bead-sort')).toBeVisible({ timeout: 20000 });

    const panels = page.locator('.react-grid-item');
    const panelCount = await panels.count();
    expect(panelCount).toBeGreaterThan(0);

    // RGL renders one handle per entry in resizeHandles — 'n' present means wired.
    const handles = page.locator('.react-resizable-handle-n');
    await expect(handles).toHaveCount(panelCount);

    const style = await handles.first().evaluate((el) => {
      const cs = getComputedStyle(el);
      return { cursor: cs.cursor, zIndex: Number(cs.zIndex), top: cs.top };
    });
    expect(style.cursor).toBe('ns-resize');
    expect(style.top).toBe('0px');
    // Must sit ABOVE the drag header (z 100) or the strip would be unreachable.
    expect(style.zIndex).toBeGreaterThan(100);

    // The other handles are unchanged (s/e/w + bottom corners).
    for (const dir of ['s', 'e', 'w', 'se', 'sw']) {
      await expect(page.locator(`.react-resizable-handle-${dir}`)).toHaveCount(panelCount);
    }
  });

  test('hovering a panel shows the top grab-bar affordance', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('bead-sort')).toBeVisible({ timeout: 20000 });

    const firstPanel = page.locator('.react-grid-item').first();
    await firstPanel.hover();
    const afterBar = await firstPanel
      .locator('.react-resizable-handle-n')
      .evaluate((el) => getComputedStyle(el, '::after').content);
    // The hover grab-bar renders (content becomes '""' instead of 'none').
    expect(afterBar).not.toBe('none');
  });
});
