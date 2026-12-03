import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { resetShellStorage } from '../helpers/reset-shell-storage';

/**
 * lo-bpjg — lo-eg78 once found slot 1's red rectangle in slot 2's saved file.
 *
 * Cause: on a new paste, App moves `activeSlotIndex` to the new slot and the
 * canvas gets a new `onAnnotationsChange`. CaptureCanvas re-ran its "emit
 * annotations" effect for the new callback while still holding the OLD slot's
 * annotations, writing them into the new slot; the reset to [] that followed
 * only cleaned it up if no second paste moved the index on first. Two quick
 * pastes left the rectangle in the middle slot.
 *
 * Here pastes land back to back (no wait between them), then each slot is
 * opened and its rectangles counted on the live stage.
 */

function pasteDetail(color: string): string {
  return color;
}

async function pasteBurst(page: Page, colors: string[], gapMs: number): Promise<void> {
  await page.evaluate(
    async ({ colors: list, gap }) => {
      const make = (color: string) => {
        const c = document.createElement('canvas');
        c.width = 50;
        c.height = 50;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 50, 50);
        return c.toDataURL('image/png').split(',')[1];
      };
      for (const color of list) {
        window.dispatchEvent(
          new CustomEvent('loupe:test:paste', { detail: { base64: make(color) } }),
        );
        if (gap > 0) await new Promise((r) => setTimeout(r, gap));
      }
    },
    { colors: colors.map(pasteDetail), gap: gapMs },
  );
}

async function stageRedRects(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          Konva: { stages: { find: (s: string) => { stroke: () => string }[] }[] };
        }
      ).Konva.stages[0]
        .find('Rect')
        .filter((r) => r.stroke() === '#ef4444').length,
  );
}

async function drawRedRect(page: Page): Promise<void> {
  await page.getByTestId('tool-rect').click();
  const box = await page.locator('[data-testid="capture-canvas"] .konvajs-content').boundingBox();
  if (!box) throw new Error('stage not visible');
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx - 20, cy - 15);
  await page.mouse.down();
  await page.mouse.move(cx + 20, cy + 15, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => stageRedRects(page)).toBe(1);
}

test.describe('A slot never inherits another slot’s annotations on fast pastes [lo-bpjg]', () => {
  for (const gap of [0, 1, 5, 16]) {
    test(`annotate slot 1, paste two more ${gap} ms apart: only slot 1 has the rectangle`, async ({
      page,
    }) => {
      await resetShellStorage(page);
      await page.goto('/');
      await page.getByTestId('canvas-panel').waitFor({ state: 'visible', timeout: 15_000 });

      await pasteBurst(page, ['#888888'], 0);
      await expect(page.getByTestId('screenshot-thumb-0')).toBeVisible({ timeout: 15_000 });
      await drawRedRect(page);

      await pasteBurst(page, ['#00aa00', '#0000ff'], gap);
      await expect(page.getByTestId('screenshot-thumb-2')).toBeVisible({ timeout: 15_000 });
      // Let every pending render and effect settle before reading slot state.
      await page.waitForTimeout(300);

      // Active slot 3 (blue) is clean.
      expect(await stageRedRects(page)).toBe(0);
      // Slot 2 is clean.
      await page.getByTestId('screenshot-thumb-1').click();
      await expect.poll(() => stageRedRects(page)).toBe(0);
      await page.waitForTimeout(200);
      expect(await stageRedRects(page)).toBe(0);
      // Slot 1 kept its rectangle.
      await page.getByTestId('screenshot-thumb-0').click();
      await expect.poll(() => stageRedRects(page)).toBe(1);
      // And back on slot 2 it is still clean (switching does not copy either).
      await page.getByTestId('screenshot-thumb-1').click();
      await page.waitForTimeout(200);
      expect(await stageRedRects(page)).toBe(0);
    });
  }
});
