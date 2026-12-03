import { test, expect } from '../fixtures';

/**
 * lo-h7t9 — canvas text size was hardcoded (14px). The toolbar now exposes a
 * text-size control for the text tool (swapping the stroke-width slider, which
 * is meaningless for text), and the chosen size flows to the editing overlay and
 * the committed annotation.
 */
// 1x1 PNG — uploaded via the canvas file input (deterministic, unlike the
// SSE ingest sink which depends on the page being connected in time).
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

async function loadImage(page: import('@playwright/test').Page) {
  const input = page.locator('[data-testid="empty-state"] input[type="file"]');
  await input.setInputFiles({ name: 'shot.png', mimeType: 'image/png', buffer: PNG_1X1 });
  // toolbar only renders once the canvas has an image
  await expect(page.getByTestId('toolbar')).toBeVisible({ timeout: 10000 });
}

test.describe('Canvas text-size control [lo-h7t9]', () => {
  test('text tool shows the text-size control; other tools show stroke width', async ({ page }) => {
    await page.goto('/');
    await loadImage(page);

    // default tool (select): stroke width shown, text size hidden
    await expect(page.getByTestId('stroke-width')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('text-size')).toHaveCount(0);

    // text tool: text size shown, stroke width hidden
    await page.getByTestId('tool-text').click();
    await expect(page.getByTestId('text-size')).toBeVisible();
    await expect(page.getByTestId('stroke-width')).toHaveCount(0);
  });

  test('the chosen size is reflected in the text-edit overlay', async ({ page }) => {
    await page.goto('/');
    await loadImage(page);

    await page.getByTestId('tool-text').click();
    const slider = page.getByTestId('text-size');
    await expect(slider).toBeVisible({ timeout: 10000 });

    // Keyboard changes to a range fire real input events React handles (the
    // native-setter trick sets the DOM value without triggering onChange).
    // 'End' jumps to the max (TEXT_SIZE_MAX = 48).
    await slider.focus();
    await slider.press('End');
    await expect(slider).toHaveValue('48');

    const canvas = page.locator('[data-testid="canvas-panel"] canvas').last();
    const box = await canvas.boundingBox();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);

    const overlay = page.getByTestId('text-edit-overlay');
    await expect(overlay).toBeVisible({ timeout: 10000 });

    // 1x1 image clamps display scale to 1, so a 48px choice maps ~1:1 — the
    // overlay must render clearly larger than the 16px default.
    const fs = await overlay.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(fs).toBeGreaterThan(24);
  });
});
