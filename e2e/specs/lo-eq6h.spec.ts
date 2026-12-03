import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { resetShellStorage } from '../helpers/reset-shell-storage';
import { LIST_VISIBLE_TIMEOUT } from '../helpers/wait-for-bead';

/**
 * lo-eq6h — the canvas panel's east/west resize handles (11px hit strips) sat
 * on top of the Konva stage's outer edges, so a drag that ended there released
 * on the handle: mouseup never reached the stage and the shape stayed an
 * unsaved 'drawing' preview (gone after a slot switch). The stage is now inset
 * clear of the handles, and a drag released anywhere off the stage still
 * finalizes (window-level mouseup).
 */

const STAGE = '[data-testid="capture-canvas"] .konvajs-content';

async function pasteSized(page: Page, width: number, height: number, color: string) {
  await page.getByTestId('canvas-panel').waitFor({ state: 'visible', timeout: LIST_VISIBLE_TIMEOUT });
  await page.evaluate(
    ({ width, height, color }) => {
      const c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, width, height);
      const base64 = c.toDataURL('image/png').split(',')[1];
      window.dispatchEvent(new CustomEvent('loupe:test:paste', { detail: { base64 } }));
    },
    { width, height, color },
  );
  await page.getByTestId('capture-canvas').waitFor({ state: 'visible', timeout: 15_000 });
  await expectImageSize(page, width, height);
}

async function expectImageSize(page: Page, width: number, height: number) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const K = (
          window as unknown as {
            Konva: { stages: { findOne: (s: string) => { image: () => HTMLImageElement } | undefined }[] };
          }
        ).Konva;
        const img = K.stages[0]?.findOne('Image')?.image();
        return img ? `${img.width}x${img.height}` : '';
      }),
    )
    .toBe(`${width}x${height}`);
}

/** Red rects on the stage: finalized ones carry a real annotationId, the preview 'drawing'. */
async function redRects(page: Page) {
  return page.evaluate(() => {
    type R = {
      stroke: () => string;
      getAttr: (k: string) => unknown;
      x: () => number;
      y: () => number;
      width: () => number;
      height: () => number;
    };
    const K = (window as unknown as { Konva: { stages: { find: (s: string) => R[] }[] } }).Konva;
    return K.stages[0]
      .find('Rect')
      .filter((r) => r.stroke() === '#ef4444')
      .map((r) => ({
        id: String(r.getAttr('annotationId')),
        left: r.x(),
        right: r.x() + r.width(),
        bottom: r.y() + r.height(),
      }));
  });
}

async function imageInfo(page: Page) {
  return page.evaluate(() => {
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
    const r = node.getClientRect();
    return { ...r, scale: r.width / node.image().width, imgW: node.image().width };
  });
}

/** Round-trip slots: the annotation survives only if it was finalized into the slot. */
async function switchAwayAndBack(page: Page) {
  await page.getByTestId('screenshot-thumb-1').click();
  await expectImageSize(page, 400, 300);
  await page.getByTestId('screenshot-thumb-0').click();
  await expectImageSize(page, 1600, 200);
}

test.describe('Canvas stage edges receive the drag [lo-eq6h]', () => {
  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
    // Slot 0: a wide screenshot that fills the stage width. Slot 1: something else to switch to.
    await pasteSized(page, 1600, 200, '#3366cc');
    await pasteSized(page, 400, 300, '#228833');
    await page.getByTestId('screenshot-thumb-0').click();
    await expectImageSize(page, 1600, 200);
  });

  test('elementFromPoint at the stage left+2 / right-2 (mid-height) hits the Konva canvas', async ({
    page,
  }) => {
    const box = await page.locator(STAGE).boundingBox();
    expect(box).toBeTruthy();
    const hits = await page.evaluate(
      ({ box, sel }) => {
        const stage = document.querySelector(sel)!;
        const y = box.y + box.height / 2;
        const at = (x: number) => {
          const el = document.elementFromPoint(x, y);
          return { tag: el?.tagName ?? null, inStage: !!el && stage.contains(el) };
        };
        return { left: at(box.x + 2), right: at(box.x + box.width - 2) };
      },
      { box: box!, sel: STAGE },
    );
    expect(hits.left).toEqual({ tag: 'CANVAS', inStage: true });
    expect(hits.right).toEqual({ tag: 'CANVAS', inStage: true });
  });

  test('a rectangle ending 2px from the stage right edge survives a slot switch', async ({ page }) => {
    const box = (await page.locator(STAGE).boundingBox())!;
    const img = await imageInfo(page);
    await page.getByTestId('tool-rect').click();

    const y = box.y + img.y + img.height / 2;
    const endX = box.x + box.width - 2;
    await page.mouse.move(endX - 80, y - 20);
    await page.mouse.down();
    await page.mouse.move(endX, y + 20, { steps: 8 });
    await page.mouse.up();

    await expect.poll(async () => (await redRects(page)).map((r) => r.id === 'drawing')).toEqual([false]);
    await switchAwayAndBack(page);
    const rects = await redRects(page);
    expect(rects).toHaveLength(1);
    expect(rects[0].id).not.toBe('drawing');
    // Its right edge is where the drag ended (2 screen px inside the image's right edge).
    const wantRight = (endX - box.x - img.x) / img.scale;
    expect(Math.abs(rects[0].right - wantRight)).toBeLessThanOrEqual(2 / img.scale);
  });

  test('a drag released outside the stage still finalizes the annotation', async ({ page }) => {
    const box = (await page.locator(STAGE).boundingBox())!;
    const img = await imageInfo(page);
    await page.getByTestId('tool-rect').click();

    const y = box.y + img.y + img.height / 2;
    await page.mouse.move(box.x + 80, y - 20);
    await page.mouse.down();
    await page.mouse.move(box.x + 10, y + 10, { steps: 4 });
    // Leave the stage past its LEFT edge (over the resize handle, into the next panel) and release there.
    await page.mouse.move(box.x - 30, y + 20, { steps: 4 });
    await page.mouse.up();

    await expect.poll(async () => (await redRects(page)).map((r) => r.id === 'drawing')).toEqual([false]);
    await switchAwayAndBack(page);
    const rects = await redRects(page);
    expect(rects).toHaveLength(1);
    // Released off-stage to the left: the rect is clamped to the stage's left edge (image x ≈ 0).
    expect(rects[0].left).toBeGreaterThanOrEqual(-1);
    expect(rects[0].left).toBeLessThan(12 / img.scale);
  });
});
