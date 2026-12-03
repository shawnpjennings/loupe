import { test, expect } from '../fixtures';

/**
 * lo-8bbp — toolbar reset controls were confusing and the canvas edit controls
 * were undiscoverable:
 *  - the panel reset-layout control used an undo-style ↺ glyph, so users clicked
 *    it expecting Undo. It now shows a three-column layout icon + a "restore
 *    default layout" tooltip.
 *  - Undo/Redo/Clear were bare uppercase text with disabled:opacity-25, nearly
 *    invisible when disabled. They now render as bordered buttons.
 *  - RESET's tooltip now spells out that it clears the workspace, not the layout.
 *  - reset-layout restores List/Detail/Canvas to the expanded side-by-side preset.
 */
test.describe('Toolbar reset controls + edit affordance [lo-8bbp]', () => {
  test('reset-layout uses an icon (not an undo glyph) with a clarifying tooltip', async ({
    page,
  }) => {
    await page.goto('/');
    const resetLayout = page.getByTestId('reset-layout-btn');
    await expect(resetLayout).toBeVisible({ timeout: 20000 });
    // icon, not the old ↺ text glyph
    await expect(resetLayout.locator('svg')).toHaveCount(1);
    await expect(resetLayout).not.toContainText('↺');
    await expect(resetLayout).toHaveAttribute('title', /reset this view.*layout/i);

    // RESET (workspace clear) is distinct and says so
    await expect(page.getByTestId('reset-btn')).toHaveAttribute('title', /clear the workspace/i);
  });

  test('reset-layout restores cramped panels to an expanded side-by-side layout', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('reset-layout-btn')).toBeVisible({ timeout: 20000 });

    // seed a cramped layout for every breakpoint (viewport-agnostic), then reload
    await page.evaluate(() => {
      const cramped = [
        { i: 'beadList', x: 0, y: 0, w: 3, h: 6, minW: 3, minH: 6 },
        { i: 'beadDetail', x: 3, y: 0, w: 3, h: 6, minW: 3, minH: 7 },
        { i: 'canvas', x: 6, y: 0, w: 3, h: 6, minW: 3, minH: 8 },
      ];
      // lo-41lp: per-view geometry lives in loupe-views-v1 — cramp the Capture view.
      const state = JSON.parse(localStorage.getItem('loupe-views-v1') ?? 'null');
      state.views.capture = { xl: cramped, lg: cramped, md: cramped, sm: cramped };
      localStorage.setItem('loupe-views-v1', JSON.stringify(state));
    });
    await page.reload();

    const canvas = page.getByTestId('canvas-panel');
    await expect(canvas).toBeVisible();
    const cramped = await canvas.boundingBox();

    await page.getByTestId('reset-layout-btn').click();
    await page.waitForFunction(() => {
      const s = JSON.parse(localStorage.getItem('loupe-views-v1') ?? 'null');
      return s?.views?.capture?.lg?.find((l: { i: string; w: number }) => l.i === 'canvas')?.w > 3;
    });

    const restored = await canvas.boundingBox();
    expect(cramped).not.toBeNull();
    expect(restored).not.toBeNull();
    // canvas grows noticeably wider once restored to the preset
    expect(restored!.width).toBeGreaterThan((cramped!.width ?? 0) + 40);
  });

  test('Undo/Redo/Clear render as bordered buttons when a canvas image is present', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('reset-btn')).toBeVisible({ timeout: 20000 });

    // push an image through the same ingest sink external capture tools use
    await page.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = 240;
      c.height = 160;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#334';
      ctx.fillRect(0, 0, 240, 160);
      const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b!), 'image/png'));
      await fetch('/api/canvas/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'image/png' },
        body: await blob.arrayBuffer(),
      });
    });

    const undo = page.getByTestId('undo');
    await expect(undo).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('redo')).toBeVisible();
    await expect(page.getByTestId('clear-all')).toBeVisible();

    // real button affordance: a solid border (not the old bare-text control)
    const border = await undo.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { width: parseFloat(cs.borderTopWidth), style: cs.borderTopStyle };
    });
    expect(border.style).toBe('solid');
    expect(border.width).toBeGreaterThanOrEqual(1);
  });
});
