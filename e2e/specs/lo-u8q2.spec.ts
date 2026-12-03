import { test, expect } from '../fixtures';

/**
 * lo-u8q2 — Bottom corners (SE/SW) are resizable for diagonal panel resize. As
 * with lo-71bd, synthetic input can't DRIVE react-grid-layout's resize (see
 * lo-fln.spec.ts), so this asserts the corner handles exist with corner dimensions, a
 * diagonal-resize cursor, and a hover affordance.
 */
test.describe('Panel corner resize [lo-u8q2]', () => {
  test('bottom corners have diagonal-resize handles with a hover affordance', async ({ page }) => {
    await page.goto('/');
    await page.locator('.react-grid-item').first().waitFor({ state: 'visible', timeout: 15000 });

    const corner = await page.evaluate(() => {
      const item = document.querySelector('.react-grid-item');
      const read = (sel: string) => {
        const el = item?.querySelector(sel);
        if (!el) return null;
        const cs = getComputedStyle(el);
        return { w: parseFloat(cs.width), h: parseFloat(cs.height), cursor: cs.cursor };
      };
      return {
        se: read('.react-resizable-handle-se'),
        sw: read('.react-resizable-handle-sw'),
      };
    });

    expect(corner.se).not.toBeNull();
    expect(corner.sw).not.toBeNull();
    expect(corner.se!.w).toBeGreaterThanOrEqual(14);
    expect(corner.se!.h).toBeGreaterThanOrEqual(14);
    // Diagonal-resize cursor (RGL's se-resize/sw-resize or the nwse/nesw aliases).
    expect(corner.se!.cursor).toMatch(/se-resize|nwse-resize/);
    expect(corner.sw!.cursor).toMatch(/sw-resize|nesw-resize/);

    // Hovering a panel reveals the mustard corner affordance.
    await page.locator('.react-grid-item').first().hover();
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const item = document.querySelector('.react-grid-item');
            const el = item?.querySelector('.react-resizable-handle-se');
            if (!el) return null;
            const cs = getComputedStyle(el, '::after');
            return { content: cs.content, bg: cs.backgroundColor };
          }),
        { timeout: 10000 },
      )
      .toMatchObject({ content: '""', bg: expect.not.stringContaining('rgba(0, 0, 0, 0)') });
  });
});
