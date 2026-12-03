import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { resetShellStorage } from '../helpers/reset-shell-storage';
import { LIST_VISIBLE_TIMEOUT } from '../helpers/wait-for-bead';

/**
 * lo-qwxg — rect / numbered-rect / arrow / freehand drawing dropped the last
 * mousemove before mouseup: handleMouseUp finalized the `currentAnnotation`
 * from its closure (the previous render's value), so when the final move and
 * the release landed before React re-rendered, the shape ended one step short.
 * Mouseup now finalizes from the pointer position at release.
 */

interface Shape {
  id: string;
  cls: string;
  /** Far corner (rects) or end point (arrow, freehand) in IMAGE coordinates. */
  end: { x: number; y: number };
}

/** Finalized annotations on the stage (the live 'drawing' preview excluded). */
async function finalizedShapes(page: Page): Promise<Shape[]> {
  return page.evaluate(() => {
    type N = {
      getAttr: (k: string) => unknown;
      getClassName: () => string;
      x: () => number;
      y: () => number;
      width: () => number;
      height: () => number;
      points?: () => number[];
      findOne?: (s: string) => N | undefined;
    };
    const K = (window as unknown as { Konva: { stages: { find: (f: (n: N) => boolean) => N[] }[] } })
      .Konva;
    const nodes = K.stages[0].find((n) => {
      const id = n.getAttr('annotationId');
      return typeof id === 'string' && id !== 'drawing';
    });
    return nodes.map((n) => {
      const cls = n.getClassName();
      let end = { x: 0, y: 0 };
      if (cls === 'Rect') end = { x: n.x() + n.width(), y: n.y() + n.height() };
      else if (cls === 'Group') {
        const r = n.findOne!('Rect')!;
        end = { x: n.x() + r.width(), y: n.y() + r.height() };
      } else if (n.points) {
        const p = n.points();
        end = { x: p[p.length - 2], y: p[p.length - 1] };
      }
      return { id: String(n.getAttr('annotationId')), cls, end };
    });
  });
}

/** Screen-space image rect + display scale (image px per screen px = 1/scale). */
async function imageScreenRect(page: Page) {
  const box = await page.locator('[data-testid="capture-canvas"] .konvajs-content').boundingBox();
  if (!box) throw new Error('stage not visible');
  const r = await page.evaluate(() => {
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
    const node = K.stages[0].findOne('Image');
    const rect = node.getClientRect();
    return { ...rect, scale: rect.width / node.image().width };
  });
  return { x: box.x + r.x, y: box.y + r.y, width: r.width, height: r.height, scale: r.scale };
}

/** Screen point → image coordinates. */
function toImage(img: { x: number; y: number; scale: number }, p: { x: number; y: number }) {
  return { x: (p.x - img.x) / img.scale, y: (p.y - img.y) / img.scale };
}

async function pasteImage(page: Page) {
  await page.getByTestId('canvas-panel').waitFor({ state: 'visible', timeout: LIST_VISIBLE_TIMEOUT });
  await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 800;
    c.height = 600;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#3366cc';
    ctx.fillRect(0, 0, 800, 600);
    const base64 = c.toDataURL('image/png').split(',')[1];
    window.dispatchEvent(new CustomEvent('loupe:test:paste', { detail: { base64 } }));
  });
  await page.getByTestId('capture-canvas').waitFor({ state: 'visible', timeout: 15_000 });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const K = (
          window as unknown as {
            Konva: { stages: { findOne: (s: string) => { image: () => HTMLImageElement } | undefined }[] };
          }
        ).Konva;
        return K.stages[0]?.findOne('Image')?.image()?.width ?? 0;
      }),
    )
    .toBe(800);
}

/** Wait for one more finalized shape than `before`, and return it. */
async function newShape(page: Page, before: number): Promise<Shape> {
  await expect.poll(async () => (await finalizedShapes(page)).length).toBe(before + 1);
  const shapes = await finalizedShapes(page);
  return shapes[shapes.length - 1];
}

/**
 * A fast flick: the last move and the release are dispatched in the SAME task,
 * so React cannot re-render between them — the case the stale closure lost.
 */
async function flickRelease(page: Page, x: number, y: number) {
  await page.evaluate(
    ({ x, y }) => {
      const el = document.querySelector('[data-testid="capture-canvas"] .konvajs-content')!;
      const o = {
        clientX: x,
        clientY: y,
        bubbles: true,
        cancelable: true,
        button: 0,
        buttons: 1,
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
      };
      el.dispatchEvent(new PointerEvent('pointermove', o));
      el.dispatchEvent(new MouseEvent('mousemove', o));
      el.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 }));
      el.dispatchEvent(new MouseEvent('mouseup', { ...o, buttons: 0 }));
    },
    { x, y },
  );
}

test.describe('Drawing ends at the release point [lo-qwxg]', () => {
  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
    await pasteImage(page);
  });

  test('rect and arrow dragged with steps: 5 end exactly at the release point', async ({ page }) => {
    const img = await imageScreenRect(page);
    const tol = 1; // ±1 image px

    for (const tool of ['rect', 'arrow'] as const) {
      await page.getByTestId(`tool-${tool}`).click();
      const before = (await finalizedShapes(page)).length;
      const y0 = tool === 'rect' ? 0.25 : 0.6;
      // Whole screen px: mouse events report integer clientX/Y, and at this display
      // scale one screen px is ~2 image px — more than the ±1 image px tolerance.
      const start = { x: Math.round(img.x + img.width * 0.3), y: Math.round(img.y + img.height * y0) };
      const release = { x: start.x + 60, y: start.y + 40 };
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(release.x, release.y, { steps: 5 });
      await page.mouse.up();

      const shape = await newShape(page, before);
      const want = toImage(img, release);
      expect(Math.abs(shape.end.x - want.x), `${tool} end x`).toBeLessThanOrEqual(tol);
      expect(Math.abs(shape.end.y - want.y), `${tool} end y`).toBeLessThanOrEqual(tol);
    }
  });

  test('a fast flick (last move + release in one task) still ends at the release point', async ({
    page,
  }) => {
    const img = await imageScreenRect(page);
    const tol = 1;
    const tools = ['rect', 'numbered-rect', 'arrow', 'freehand'] as const;

    for (const [i, tool] of tools.entries()) {
      await page.getByTestId(`tool-${tool}`).click();
      const before = (await finalizedShapes(page)).length;
      const start = {
        x: Math.round(img.x + img.width * 0.15),
        y: Math.round(img.y + img.height * (0.15 + i * 0.18)),
      };
      const release = { x: start.x + Math.round(img.width * 0.5), y: start.y + 20 };
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      // One small real move so the drawing is under way, then the flick.
      await page.mouse.move(start.x + 8, start.y + 2);
      await flickRelease(page, release.x, release.y);
      await page.mouse.up(); // release Playwright's button state (no-op for the app)

      const shape = await newShape(page, before);
      const want = toImage(img, release);
      expect(Math.abs(shape.end.x - want.x), `${tool} end x`).toBeLessThanOrEqual(tol);
      expect(Math.abs(shape.end.y - want.y), `${tool} end y`).toBeLessThanOrEqual(tol);
    }
  });
});
