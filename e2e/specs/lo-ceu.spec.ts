import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { pasteImageFromFile } from '../helpers/paste-image';
import { clickOnKonvaStage } from '../helpers/draw-on-canvas';
import { resetShellStorage } from '../helpers/reset-shell-storage';

const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');

/**
 * lo-ceu — Canvas click-to-annotate: the Number tool drops a sequential,
 * auto-colored badge at the clicked point (12-color cycling palette, no color
 * wheel). Annotations are read back off the live Konva stage.
 */

/** Read badge numbers (Text) and badge fills (Circle) off the live Konva stage. */
async function readBadges(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const konva = (window as unknown as { Konva?: { stages: unknown[] } }).Konva;
    if (!konva || konva.stages.length === 0) return { numbers: [], fills: [] };
    const stage = konva.stages[konva.stages.length - 1] as {
      find: (sel: string) => Array<{ text?: () => string; fill?: () => string }>;
    };
    const numbers = stage.find('Text').map((t) => (t.text ? t.text() : ''));
    const fills = stage.find('Circle').map((c) => (c.fill ? c.fill() : ''));
    return { numbers, fills };
  });
}

test.describe('Click-to-annotate Number tool [lo-ceu]', () => {
  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();
  });

  test('the Number tool exists in the toolbar and is selectable', async ({ page }) => {
    const tool = page.getByTestId('tool-number');
    await expect(tool).toBeVisible();
    await tool.click();
    await expect(tool).toHaveClass(/bg-loupe-accent/);
  });

  test('clicking places sequential, color-cycling numbered badges', async ({ page }) => {
    await page.getByTestId('tool-number').click();

    await clickOnKonvaStage(page, { x: 0.3, y: 0.3 });
    await clickOnKonvaStage(page, { x: 0.5, y: 0.4 });
    await clickOnKonvaStage(page, { x: 0.7, y: 0.5 });

    // Three annotations were created (undo enabled).
    await expect(page.getByTestId('undo')).not.toBeDisabled({ timeout: 2000 });

    const { numbers, fills } = await readBadges(page);
    expect(numbers).toEqual(['1', '2', '3']);
    // #1 blue, #2 green, #3 red (first three of the 12-color palette).
    expect(fills).toEqual(['#3b82f6', '#22c55e', '#ef4444']);
  });

  test('numbering resets after Clear', async ({ page }) => {
    await page.getByTestId('tool-number').click();
    await clickOnKonvaStage(page, { x: 0.3, y: 0.3 });
    await clickOnKonvaStage(page, { x: 0.5, y: 0.4 });
    expect((await readBadges(page)).numbers).toEqual(['1', '2']);

    // Clear all annotations — the toolbar clear shows a window.confirm; accept it.
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByTestId('toolbar-clear').click();
    await expect.poll(async () => (await readBadges(page)).numbers).toEqual([]);

    // A new badge starts back at #1.
    await clickOnKonvaStage(page, { x: 0.4, y: 0.4 });
    await expect.poll(async () => (await readBadges(page)).numbers).toEqual(['1']);
  });

  test('badges survive undo/redo', async ({ page }) => {
    await page.getByTestId('tool-number').click();
    await clickOnKonvaStage(page, { x: 0.3, y: 0.3 });
    await clickOnKonvaStage(page, { x: 0.5, y: 0.4 });
    expect((await readBadges(page)).numbers).toEqual(['1', '2']);

    await page.getByTestId('undo').click();
    expect((await readBadges(page)).numbers).toEqual(['1']);

    await page.getByTestId('redo').click();
    expect((await readBadges(page)).numbers).toEqual(['1', '2']);
  });
});
