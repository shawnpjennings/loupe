import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { pasteImageFromFile } from '../helpers/paste-image';

const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');

test.describe('Canvas Cursor [lo-vw9]', () => {
  test('text tool uses I-beam cursor, rect uses crosshair, select uses default', async ({
    page,
  }) => {
    await page.goto('/');
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible({ timeout: 10_000 });

    const stage = page.locator('[data-testid="capture-canvas"] .konvajs-content');
    await stage.waitFor({ state: 'visible', timeout: 10_000 });

    await page.getByTestId('tool-text').click();
    await expect(stage).toHaveCSS('cursor', 'text');

    await page.getByTestId('tool-rect').click();
    await expect(stage).toHaveCSS('cursor', 'crosshair');

    await page.keyboard.press('v');
    await expect(page.getByTestId('tool-select')).toHaveClass(/bg-loupe-accent/);
    await expect(stage).toHaveCSS('cursor', 'default');
  });
});
