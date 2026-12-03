import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { LIST_VISIBLE_TIMEOUT } from '../helpers/wait-for-bead';

/**
 * lo-574e — at 1280x720 the canvas tool dock's row of tool buttons was wider
 * than the dock (scrollWidth 302 > clientWidth 285): Select sat outside the
 * dock's left border and Eraser outside its right. The tool row and colour row
 * now wrap inside the dock. Checked at the default Capture layout and at a
 * minimum-width (3-column) canvas panel. Read-only: nothing to clean up.
 */

async function seedCanvasWidth(page: Page, w: number | null) {
  await page.goto('/');
  await expect(page.getByTestId('reset-layout-btn')).toBeVisible({ timeout: LIST_VISIBLE_TIMEOUT });
  await page.evaluate((canvasW) => {
    if (canvasW === null) {
      localStorage.removeItem('loupe-views-v1');
      return;
    }
    const lg = [
      { i: 'beadList', x: 0, y: 0, w: 7, h: 14, minW: 3, minH: 6 },
      { i: 'beadDetail', x: 7, y: 0, w: 7, h: 14, minW: 3, minH: 7 },
      { i: 'canvas', x: 14, y: 0, w: canvasW, h: 14, minW: 3, minH: 8 },
    ];
    const state = JSON.parse(localStorage.getItem('loupe-views-v1') ?? 'null');
    state.views.capture = { ...state.views.capture, lg };
    localStorage.setItem('loupe-views-v1', JSON.stringify(state));
  }, w);
  await page.reload();
  await expect(page.getByTestId('canvas-panel')).toBeVisible({ timeout: LIST_VISIBLE_TIMEOUT });
  await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 800;
    c.height = 500;
    c.getContext('2d')!.fillRect(0, 0, 800, 500);
    window.dispatchEvent(
      new CustomEvent('loupe:test:paste', {
        detail: { base64: c.toDataURL('image/png').split(',')[1] },
      }),
    );
  });
  await expect(page.getByTestId('toolbar')).toBeVisible({ timeout: 15_000 });
}

async function dockReport(page: Page) {
  return page.evaluate(() => {
    const dock = document.querySelector<HTMLElement>('[data-testid="toolbar"]')!;
    const d = dock.getBoundingClientRect();
    const outside = [...dock.querySelectorAll<HTMLElement>('[data-testid^="tool-"]')]
      .filter((b) => {
        const r = b.getBoundingClientRect();
        return (
          r.left < d.left - 0.5 ||
          r.right > d.right + 0.5 ||
          r.top < d.top - 0.5 ||
          r.bottom > d.bottom + 0.5
        );
      })
      .map((b) => b.dataset.testid);
    return {
      scrollWidth: dock.scrollWidth,
      clientWidth: dock.clientWidth,
      tools: dock.querySelectorAll('[data-testid^="tool-"]').length,
      outside,
    };
  });
}

test.describe('Canvas tool dock stays inside its border [lo-574e]', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  for (const [label, w] of [
    ['default Capture layout', null],
    ['minimum-width canvas panel (3 cols)', 3],
    ['narrow canvas panel (5 cols)', 5],
  ] as const) {
    test(`${label}: scrollWidth <= clientWidth and every tool button inside the dock`, async ({
      page,
    }) => {
      await seedCanvasWidth(page, w);
      const r = await dockReport(page);
      expect(r.tools).toBe(8);
      expect(r.scrollWidth).toBeLessThanOrEqual(r.clientWidth);
      expect(r.outside).toEqual([]);
    });
  }
});
