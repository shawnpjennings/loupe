import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { pasteImageFromFile } from '../helpers/paste-image';
import { clickOnKonvaStage, dblClickOnKonvaStage } from '../helpers/draw-on-canvas';

const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');
const TEXT_POINT = { x: 0.5, y: 0.5 };

test.describe('Canvas Text Edit', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();
  });

  test('multi-line text callout with Shift+Enter', async ({ page }) => {
    await page.getByTestId('tool-text').click();
    await clickOnKonvaStage(page, TEXT_POINT);

    const textarea = page.getByTestId('text-edit-overlay');
    await expect(textarea).toBeVisible({ timeout: 3000 });

    await textarea.fill('');
    await textarea.type('Line one');
    await page.keyboard.press('Shift+Enter');
    await textarea.type('Line two');
    await page.keyboard.press('Enter');

    await expect(textarea).not.toBeVisible();

    const undoBtn = page.getByTestId('undo');
    await expect(undoBtn).not.toBeDisabled();
  });

  test('double-click text annotation opens inline edit', async ({ page }) => {
    await page.getByTestId('tool-text').click();
    await clickOnKonvaStage(page, TEXT_POINT);

    const textarea = page.getByTestId('text-edit-overlay');
    await expect(textarea).toBeVisible({ timeout: 3000 });
    await textarea.fill('Original text');
    await page.keyboard.press('Enter');
    await expect(textarea).not.toBeVisible();

    await page.keyboard.press('v');
    await expect(page.getByTestId('tool-select')).toHaveClass(/bg-loupe-accent/);
    await dblClickOnKonvaStage(page, TEXT_POINT);

    await expect(textarea).toBeVisible({ timeout: 5000 });
    await textarea.fill('Edited text');
    await page.keyboard.press('Enter');
    await expect(textarea).not.toBeVisible();
  });

  test('Escape during inline edit discards changes', async ({ page }) => {
    await page.getByTestId('tool-text').click();
    await clickOnKonvaStage(page, TEXT_POINT);

    const textarea = page.getByTestId('text-edit-overlay');
    await expect(textarea).toBeVisible({ timeout: 3000 });
    await textarea.fill('Keep this text');
    await page.keyboard.press('Enter');
    await expect(textarea).not.toBeVisible();

    await page.keyboard.press('v');
    await expect(page.getByTestId('tool-select')).toHaveClass(/bg-loupe-accent/);
    await dblClickOnKonvaStage(page, TEXT_POINT);
    await expect(textarea).toBeVisible({ timeout: 5000 });

    await textarea.fill('Changed text');
    await page.keyboard.press('Escape');
    await expect(textarea).not.toBeVisible();
  });
});
