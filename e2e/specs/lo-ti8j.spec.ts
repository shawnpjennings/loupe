import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { LIST_VISIBLE_TIMEOUT } from '../helpers/wait-for-bead';

/**
 * lo-ti8j — SPJ, 2026-11-30: "Can we fil up the window with the panels so they
 * arent all squished together on the left?" Capture's default List · Detail ·
 * Canvas stopped at 20 of 32 / 16 of 24 columns (the right third empty), rows
 * were capped at 32px (an empty band above the footer on a tall window), the
 * header wrapped to a second row once an image was on the canvas (Save Images /
 * Undo / Redo / Clear), and at 1280 the canvas tool dock spilled past its own
 * border (lo-574e).
 *
 * Now: every default view fills the grid's width and height; the canvas-only
 * actions sit in the Canvas panel's title bar; the dock wraps inside itself and
 * sits above the stage. Saved layouts are not migrated — Reset view picks up the
 * new defaults. Read-only: no beads are created, so there is nothing to clean up.
 */

const SIZES = [
  { width: 1280, height: 720 },
  { width: 1600, height: 900 },
  { width: 1920, height: 1080 },
] as const;

const VIEWS = ['/', '/focus', '/list', '/kanban', '/mission'] as const;

/** Visible grid items vs the grid's own content box and the footer. */
async function gridFill(page: Page) {
  return page.evaluate(() => {
    const shell = document.querySelector<HTMLElement>('[data-testid="panel-shell"]')!;
    const s = shell.getBoundingClientRect();
    const cs = getComputedStyle(shell);
    const left = s.left + parseFloat(cs.paddingLeft);
    const right = s.right - parseFloat(cs.paddingRight);
    const footerTop = document
      .querySelector('[data-testid="app-footer"]')!
      .getBoundingClientRect().top;
    const items = [...document.querySelectorAll<HTMLElement>('.panel-grid .react-grid-item')]
      .filter((el) => el.offsetParent !== null)
      .map((el) => el.getBoundingClientRect());
    return {
      count: items.length,
      leftGap: Math.round(Math.min(...items.map((r) => r.left)) - left),
      rightGap: Math.round(right - Math.max(...items.map((r) => r.right))),
      bottomGap: Math.round(footerTop - Math.max(...items.map((r) => r.bottom))),
    };
  });
}

async function pasteImage(page: Page) {
  await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 1200;
    c.height = 800;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#3366cc';
    ctx.fillRect(0, 0, 1200, 800);
    window.dispatchEvent(
      new CustomEvent('loupe:test:paste', {
        detail: { base64: c.toDataURL('image/png').split(',')[1] },
      }),
    );
  });
  await expect(page.getByTestId('undo')).toBeVisible({ timeout: 15_000 });
}

/** Distinct rows the header card's groups sit on (1 = no wrap). */
async function headerRows(page: Page) {
  return page.evaluate(() => {
    const card = document.querySelector('[data-testid="app-chrome"] .app-chrome-card')!;
    const centers = [...card.children]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0)
      .map((r) => Math.round((r.top + r.bottom) / 2 / 20));
    return new Set(centers).size;
  });
}

/** The dock's content fits its box, every tool button is inside it, and it ends above the stage. */
async function dockFit(page: Page) {
  return page.evaluate(() => {
    const dock = document.querySelector<HTMLElement>('[data-testid="toolbar"]')!;
    const d = dock.getBoundingClientRect();
    const stage = document
      .querySelector('[data-testid="capture-canvas"] .capture-stage')!
      .getBoundingClientRect();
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
      overflow: dock.scrollWidth - dock.clientWidth,
      outside,
      dockBottomOverStage: Math.round(d.bottom - stage.top),
    };
  });
}

for (const size of SIZES) {
  test.describe(`Panels fill the window at ${size.width}x${size.height} [lo-ti8j]`, () => {
    test.use({ viewport: size });

    test('every default view fills the width and height, one header row', async ({ page }) => {
      await page.goto('/');
      await page.evaluate(() => localStorage.removeItem('loupe-views-v1'));
      for (const view of VIEWS) {
        await page.goto(view);
        await page
          .locator('.panel-grid .react-grid-item')
          .first()
          .waitFor({ timeout: LIST_VISIBLE_TIMEOUT });
        await expect
          .poll(async () => {
            const f = await gridFill(page);
            // Left/right: flush with the grid's content box. Bottom: only the grid's
            // own padding + the shell's bottom padding (~32px) above the footer.
            const ok =
              f.count > 0 &&
              Math.abs(f.leftGap) <= 2 &&
              Math.abs(f.rightGap) <= 2 &&
              f.bottomGap >= 0 &&
              f.bottomGap <= 48;
            return ok ? 'fills' : `${view} ${JSON.stringify(f)}`;
          })
          .toBe('fills');
      }
      await page.goto('/');
      await expect(page.getByTestId('canvas-panel')).toBeVisible({ timeout: LIST_VISIBLE_TIMEOUT });
      expect(await headerRows(page)).toBe(1);
    });

    test('with an image loaded: header stays one row, dock fits and sits above the canvas', async ({
      page,
    }) => {
      await page.goto('/');
      await page.evaluate(() => localStorage.removeItem('loupe-views-v1'));
      await page.reload();
      await expect(page.getByTestId('canvas-panel')).toBeVisible({ timeout: LIST_VISIBLE_TIMEOUT });
      const before = (await page.getByTestId('app-chrome').boundingBox())!.height;
      await pasteImage(page);

      expect(await headerRows(page)).toBe(1);
      const after = (await page.getByTestId('app-chrome').boundingBox())!.height;
      expect(after).toBeLessThanOrEqual(before + 1);

      // Canvas-only actions live in the Canvas panel's title bar, not the header.
      const canvasPanel = page.getByTestId('canvas-panel');
      for (const id of ['save-images', 'undo', 'redo', 'clear-all']) {
        await expect(canvasPanel.getByTestId(id)).toBeVisible();
        await expect(page.getByTestId('app-chrome').getByTestId(id)).toHaveCount(0);
      }

      const dock = await dockFit(page);
      expect(dock.overflow).toBeLessThanOrEqual(0);
      expect(dock.outside).toEqual([]);
      expect(dock.dockBottomOverStage).toBeLessThanOrEqual(0);
    });
  });
}

test.describe('Canvas title-bar actions and narrow canvas [lo-ti8j, lo-574e]', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test('Undo / Redo / Clear in the Canvas title bar act on the canvas', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.removeItem('loupe-views-v1'));
    await page.reload();
    await expect(page.getByTestId('canvas-panel')).toBeVisible({ timeout: LIST_VISIBLE_TIMEOUT });
    await pasteImage(page);
    const panelBefore = (await page.getByTestId('canvas-panel').boundingBox())!;

    await expect(page.getByTestId('undo')).toBeDisabled();
    await page.getByTestId('tool-rect').click();
    const stage = (await page
      .locator('[data-testid="capture-canvas"] .konvajs-content')
      .boundingBox())!;
    await page.mouse.move(stage.x + 60, stage.y + 60);
    await page.mouse.down();
    await page.mouse.move(stage.x + 160, stage.y + 140, { steps: 6 });
    await page.mouse.up();

    await expect(page.getByTestId('undo')).toBeEnabled();
    await page.getByTestId('undo').click();
    await expect(page.getByTestId('redo')).toBeEnabled();
    await page.getByTestId('redo').click();
    await expect(page.getByTestId('undo')).toBeEnabled();

    // A press on a title-bar button must not start a panel drag.
    await page.getByTestId('clear-all').click();
    const panelAfter = (await page.getByTestId('canvas-panel').boundingBox())!;
    expect(Math.round(panelAfter.x)).toBe(Math.round(panelBefore.x));
    expect(Math.round(panelAfter.y)).toBe(Math.round(panelBefore.y));
  });

  test('a saved layout is left alone until Reset view; the dock fits a minimum-width canvas', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('reset-layout-btn')).toBeVisible({
      timeout: LIST_VISIBLE_TIMEOUT,
    });
    // The pre-lo-ti8j Capture default at lg (1280 → 24 cols) with a minimum-width (3-col) canvas.
    await page.evaluate(() => {
      const saved = [
        { i: 'beadList', x: 0, y: 0, w: 5, h: 14, minW: 3, minH: 6 },
        { i: 'beadDetail', x: 5, y: 0, w: 5, h: 14, minW: 3, minH: 7 },
        { i: 'canvas', x: 10, y: 0, w: 3, h: 14, minW: 3, minH: 8 },
      ];
      const state = JSON.parse(localStorage.getItem('loupe-views-v1') ?? 'null');
      state.views.capture = { ...state.views.capture, lg: saved };
      localStorage.setItem('loupe-views-v1', JSON.stringify(state));
    });
    await page.reload();
    await expect(page.getByTestId('canvas-panel')).toBeVisible({ timeout: LIST_VISIBLE_TIMEOUT });

    const narrow = (await page.getByTestId('canvas-panel').boundingBox())!;
    expect(narrow.width).toBeLessThan(200);
    expect(
      await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('loupe-views-v1') ?? 'null');
        return s.views.capture.lg.find((l: { i: string }) => l.i === 'canvas').w;
      }),
    ).toBe(3);

    await pasteImage(page);
    const dock = await dockFit(page);
    expect(dock.overflow).toBeLessThanOrEqual(0);
    expect(dock.outside).toEqual([]);
    expect(dock.dockBottomOverStage).toBeLessThanOrEqual(0);

    await page.getByTestId('reset-layout-btn').click();
    await expect
      .poll(async () => {
        const f = await gridFill(page);
        return Math.abs(f.rightGap) <= 2 ? 'fills' : JSON.stringify(f);
      })
      .toBe('fills');
  });
});
