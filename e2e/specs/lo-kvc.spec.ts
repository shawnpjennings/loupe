import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { pasteImageFromFile } from '../helpers/paste-image';
import { drawOnKonvaStage, clickOnKonvaStage } from '../helpers/draw-on-canvas';
import { resetShellStorage } from '../helpers/reset-shell-storage';

const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');

/**
 * lo-kvc — Numbered-region tool: draw a rectangle that auto-numbers on release
 * and opens/focuses the bead form with the annotation number as context. Shares
 * the sequential badge numbering with the click-to-annotate Number tool (lo-ceu).
 */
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

test.describe('Numbered-region tool [lo-kvc]', () => {
  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();
  });

  test('the Numbered-region tool exists and is selectable', async ({ page }) => {
    const tool = page.getByTestId('tool-numbered-rect');
    await expect(tool).toBeVisible();
    await tool.click();
    await expect(tool).toHaveClass(/bg-loupe-accent/);
  });

  test('drawing a rectangle auto-numbers it and focuses the form with #N context', async ({
    page,
  }) => {
    await page.getByTestId('tool-numbered-rect').click();
    await drawOnKonvaStage(page, { x: 0.3, y: 0.25 }, { x: 0.6, y: 0.55 });

    // Badge #1 was placed.
    await expect(page.getByTestId('undo')).not.toBeDisabled({ timeout: 2000 });
    expect((await readBadges(page)).numbers).toEqual(['1']);

    // The form surfaces the annotation number and focuses the title.
    await expect(page.getByTestId('annotation-context')).toContainText('#1 annotation');
    await expect(page.getByTestId('issue-title')).toBeFocused();
  });

  test('numbers stay sequential and colors cycle across multiple regions', async ({ page }) => {
    await page.getByTestId('tool-numbered-rect').click();
    await drawOnKonvaStage(page, { x: 0.2, y: 0.2 }, { x: 0.4, y: 0.4 });
    await drawOnKonvaStage(page, { x: 0.5, y: 0.5 }, { x: 0.7, y: 0.7 });

    const { numbers, fills } = await readBadges(page);
    expect(numbers).toEqual(['1', '2']);
    expect(fills).toEqual(['#3b82f6', '#22c55e']); // #1 blue, #2 green
  });

  test('sequence is shared with the click-to-annotate Number tool', async ({ page }) => {
    // A point marker (#1) then a numbered region (#2) — one shared sequence.
    await page.getByTestId('tool-number').click();
    await clickOnKonvaStage(page, { x: 0.3, y: 0.3 });

    await page.getByTestId('tool-numbered-rect').click();
    await drawOnKonvaStage(page, { x: 0.5, y: 0.4 }, { x: 0.7, y: 0.65 });

    expect((await readBadges(page)).numbers).toEqual(['1', '2']);
  });
});
