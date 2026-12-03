import { test, expect } from '../fixtures';
import { pasteImageFromFile } from '../helpers/paste-image';
import { clickOnKonvaStage } from '../helpers/draw-on-canvas';
import { join } from 'node:path';

const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');

test('text tool: click creates editable text input', async ({ page }) => {
  await page.goto('/');
  await pasteImageFromFile(page, FIXTURE);
  await page.waitForSelector('[data-testid="capture-canvas"]');

  // Click text tool
  await page.click('[data-testid="tool-text"]');
  await expect(page.locator('[data-testid="tool-text"]')).toHaveClass(/bg-loupe-accent/);

  await clickOnKonvaStage(page, { x: 0.5, y: 0.5 });

  // The text editing input should appear and be focused
  const input = page.getByTestId('capture-canvas').getByRole('textbox');
  await expect(input).toBeVisible({ timeout: 2000 });
  await expect(input).toBeFocused();

  // Type some text and press Enter
  await input.fill('Bug here');
  await input.press('Enter');

  // Input should disappear after committing
  await expect(input).not.toBeVisible({ timeout: 1000 });
});

test('text tool: cursor changes to text cursor', async ({ page }) => {
  await page.goto('/');
  await pasteImageFromFile(page, FIXTURE);
  await page.waitForSelector('[data-testid="capture-canvas"]');

  // Click text tool
  await page.click('[data-testid="tool-text"]');

  // Check cursor on the konva stage
  const cursor = await page
    .locator('.konvajs-content')
    .evaluate((el) => window.getComputedStyle(el.closest('[style]') || el).cursor);
  // Text tool uses 'text' cursor (updated in Wave 1 lo-vw9)
  expect(cursor).toBe('text');
});
