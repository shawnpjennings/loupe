import { test, expect } from '../fixtures';

/**
 * lo-71bd — Panel resize edges are easier to grab: wider hit strips and a mustard
 * hover affordance on every resizable edge (side + bottom). NOTE: synthetic input
 * can't DRIVE react-grid-layout's resize (see lo-fln.spec.ts), so this asserts the
 * widened handle dimensions + the hover affordance, not the drag itself.
 */
test.describe('Panel resize edges [lo-71bd]', () => {
  test('resize handles are widened and show a mustard hover affordance', async ({ page }) => {
    await page.goto('/');
    await page.locator('.react-grid-item').first().waitFor({ state: 'visible', timeout: 15000 });

    // Hit strips widened (side ≥10px wide, bottom ≥10px tall).
    const dims = await page.evaluate(() => {
      const read = (sel: string) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const cs = getComputedStyle(el);
        return { w: parseFloat(cs.width), h: parseFloat(cs.height) };
      };
      return {
        e: read('.react-resizable-handle-e'),
        w: read('.react-resizable-handle-w'),
        s: read('.react-resizable-handle-s'),
      };
    });
    expect(dims.e!.w).toBeGreaterThanOrEqual(10);
    expect(dims.w!.w).toBeGreaterThanOrEqual(10);
    expect(dims.s!.h).toBeGreaterThanOrEqual(10);

    // Hovering a panel reveals the mustard grab affordance on side + bottom edges.
    await page.locator('.react-grid-item').first().hover();
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const item = document.querySelector('.react-grid-item');
            if (!item) return null;
            const after = (sel: string) => {
              const el = item.querySelector(sel);
              if (!el) return null;
              const cs = getComputedStyle(el, '::after');
              return { content: cs.content, bg: cs.backgroundColor };
            };
            return {
              e: after('.react-resizable-handle-e'),
              s: after('.react-resizable-handle-s'),
            };
          }),
        { timeout: 10000 },
      )
      .toMatchObject({
        e: { content: '""', bg: expect.not.stringContaining('rgba(0, 0, 0, 0)') },
        s: { content: '""', bg: expect.not.stringContaining('rgba(0, 0, 0, 0)') },
      });
  });
});
