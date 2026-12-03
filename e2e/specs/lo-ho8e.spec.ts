import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { existsSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { pasteColoredImage } from '../helpers/paste-image';
import { resetShellStorage } from '../helpers/reset-shell-storage';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-ho8e — lo-8az5 flaked once: Ctrl+S right after drawing on an already-saved slot
 * wrote nothing. App's Ctrl+S pass read the slot list, which learns about a stroke one
 * render later (CaptureCanvas reports annotations from an effect), so a key landing in
 * between still saw the slot as saved and skipped it. The canvas now publishes its live
 * annotations (tagged with their image) before the next input event, and the save pass
 * judges the active slot by them.
 *
 * Here Ctrl+S lands in that gap on purpose (see strokeThenSaveInTheGap), five times in a row.
 */
const SHOTS = join(TEST_WORKSPACE, 'docs', 'ticket_images');
let before: string[] = [];

function listing(): string[] {
  return existsSync(SHOTS) ? readdirSync(SHOTS).sort() : [];
}
function added(): string[] {
  return listing().filter((f) => !before.includes(f));
}

async function redRects(page: Page): Promise<number> {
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

/**
 * A real stroke, and Ctrl+S sent from a microtask queued by the stroke's mouseup: it runs
 * after React has rendered the canvas (that render flushes in an earlier microtask) but
 * before App's own re-render task, which is exactly when the old save pass read a stale
 * slot list.
 */
async function strokeThenSaveInTheGap(page: Page, offset: number): Promise<void> {
  await page.evaluate(() => {
    window.addEventListener(
      'mouseup',
      () =>
        queueMicrotask(() =>
          window.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 's',
              ctrlKey: true,
              bubbles: true,
              cancelable: true,
            }),
          ),
        ),
      { once: true },
    );
  });
  const box = await page.locator('[data-testid="capture-canvas"] .konvajs-content').boundingBox();
  if (!box) throw new Error('stage not visible');
  const x = box.x + box.width / 2 - 20 + offset;
  const y = box.y + box.height / 2 - 15 + offset;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 30, y + 20, { steps: 4 });
  await page.mouse.up();
}

test.describe('Ctrl+S right after a stroke always re-saves the slot [lo-ho8e]', () => {
  test.beforeAll(() => {
    before = listing();
  });

  test.afterAll(() => {
    for (const f of added()) {
      try {
        unlinkSync(join(SHOTS, f));
      } catch {
        /* best effort */
      }
    }
  });

  test('five strokes, each followed at once by Ctrl+S, give five re-saves', async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
    await pasteColoredImage(page, '#00ff00');
    await page.keyboard.press('Control+s');
    await expect(page.getByTestId('screenshot-chip-0')).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => added().length).toBe(1);
    await page.getByTestId('tool-rect').click();

    let current = added()[0];
    for (let i = 0; i < 5; i++) {
      await strokeThenSaveInTheGap(page, i * 3);
      // The stroke really drew a rectangle (i+1 of them by now).
      await expect.poll(() => redRects(page)).toBe(i + 1);
      // The re-save replaces the slot's file: a new name appears, the old one goes.
      await expect
        .poll(() => added().filter((f) => f !== current), { timeout: 15_000 })
        .toHaveLength(1);
      await expect.poll(() => existsSync(join(SHOTS, current)), { timeout: 15_000 }).toBe(false);
      current = added()[0];
      await expect(page.getByTestId('screenshot-chip-1')).toHaveCount(0);
    }
  });
});
