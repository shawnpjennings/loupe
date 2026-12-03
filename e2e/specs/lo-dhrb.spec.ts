import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { resetShellStorage } from '../helpers/reset-shell-storage';
import { LIST_VISIBLE_TIMEOUT } from '../helpers/wait-for-bead';

/**
 * lo-dhrb — at a 1280x720 window the panel grid ran past the app footer: rows
 * were a fixed 32px, so Capture's 14-row panels were ~604px tall in a ~560px
 * space and the bottom ~60px of the canvas stage sat under the footer
 * (unreachable for drawing). Rows now shrink so the grid fits between the
 * header and the footer.
 */

const STAGE = '[data-testid="capture-canvas"] .konvajs-content';

test.describe('Panel grid fits above the footer at 1280x720 [lo-dhrb]', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
    await page.getByTestId('canvas-panel').waitFor({ state: 'visible', timeout: LIST_VISIBLE_TIMEOUT });
  });

  async function panelBottomsVsFooter(page: Page) {
    return page.evaluate(() => {
      const footerTop = document.querySelector('[data-testid="app-footer"]')!.getBoundingClientRect().top;
      const panels = [...document.querySelectorAll<HTMLElement>('.panel-grid .react-grid-item')]
        .filter((el) => el.offsetParent !== null)
        .map((el) => ({
          id: el.querySelector('[data-panel-id]')?.getAttribute('data-panel-id') ?? el.dataset.panelId ?? '?',
          bottom: Math.round(el.getBoundingClientRect().bottom),
        }));
      return { footerTop: Math.round(footerTop), panels };
    });
  }

  for (const view of ['/', '/focus', '/list', '/kanban', '/mission'] as const) {
    test(`every visible panel's bottom <= footer top in ${view}`, async ({ page }) => {
      if (view !== '/') {
        await page.goto(view);
        await page.locator('.panel-grid .react-grid-item').first().waitFor({ timeout: LIST_VISIBLE_TIMEOUT });
      }
      await expect
        .poll(async () => {
          const { footerTop, panels } = await panelBottomsVsFooter(page);
          return panels.length > 0 && panels.every((p) => p.bottom <= footerTop)
            ? 'fits'
            : JSON.stringify({ footerTop, panels });
        })
        .toBe('fits');
    });
  }

  test('a rectangle drawn at the very bottom of a tall screenshot draws', async ({ page }) => {
    await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 1000;
      c.height = 1600;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#3366cc';
      ctx.fillRect(0, 0, 1000, 1600);
      const base64 = c.toDataURL('image/png').split(',')[1];
      window.dispatchEvent(new CustomEvent('loupe:test:paste', { detail: { base64 } }));
    });
    await page.getByTestId('capture-canvas').waitFor({ state: 'visible', timeout: 15_000 });
    const box = (await page.locator(STAGE).boundingBox())!;
    const img = await page.evaluate(() => {
      const K = (
        window as unknown as {
          Konva: {
            stages: {
              findOne: (s: string) => {
                getClientRect: () => { x: number; y: number; width: number; height: number };
                image: () => HTMLImageElement;
              };
            }[];
          };
        }
      ).Konva;
      const n = K.stages[0].findOne('Image');
      const r = n.getClientRect();
      return { ...r, scale: r.width / n.image().width, h: n.image().height };
    });

    // The tall image fills the stage height, so its bottom row is the stage's bottom row.
    const startX = box.x + img.x + 6;
    const startY = box.y + img.y + img.height - 2;
    const hit = await page.evaluate(
      ({ x, y, sel }) => {
        const el = document.elementFromPoint(x, y);
        return { tag: el?.tagName ?? null, inStage: !!el && document.querySelector(sel)!.contains(el) };
      },
      { x: startX, y: startY, sel: STAGE },
    );
    expect(hit).toEqual({ tag: 'CANVAS', inStage: true });

    await page.getByTestId('tool-rect').click();
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 30, startY - 30, { steps: 5 });
    await page.mouse.up();

    await expect
      .poll(() =>
        page.evaluate(() => {
          type R = { stroke: () => string; getAttr: (k: string) => unknown; y: () => number; height: () => number };
          const K = (window as unknown as { Konva: { stages: { find: (s: string) => R[] }[] } }).Konva;
          return K.stages[0]
            .find('Rect')
            .filter((r) => r.stroke() === '#ef4444' && r.getAttr('annotationId') !== 'drawing')
            .map((r) => r.y() + r.height());
        }),
      )
      .toEqual([expect.any(Number)]);
    const bottoms = await page.evaluate(() => {
      type R = { stroke: () => string; y: () => number; height: () => number };
      const K = (window as unknown as { Konva: { stages: { find: (s: string) => R[] }[] } }).Konva;
      return K.stages[0]
        .find('Rect')
        .filter((r) => r.stroke() === '#ef4444')
        .map((r) => r.y() + r.height());
    });
    // The rect reaches the image's bottom edge (within the 2 screen px the drag started inside it).
    expect(bottoms[0]).toBeGreaterThan(img.h - 4 / img.scale);
  });
});
