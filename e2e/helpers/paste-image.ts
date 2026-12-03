import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

/**
 * Simulate pasting an image by dispatching a custom event.
 * Browser clipboard API is restricted in automated tests,
 * so we use the loupe:test:paste custom event instead.
 */
export async function pasteImageFromFile(page: Page, imagePath: string): Promise<void> {
  // Ensure the canvas panel (and paste listener) is mounted
  await page.getByTestId('canvas-panel').waitFor({ state: 'visible', timeout: 15_000 });

  const imageBuffer = readFileSync(imagePath);
  const base64 = imageBuffer.toString('base64');

  await page.evaluate((b64) => {
    window.dispatchEvent(
      new CustomEvent('loupe:test:paste', {
        detail: { base64: b64 },
      }),
    );
  }, base64);

  await page.getByTestId('capture-canvas').waitFor({ state: 'visible', timeout: 15_000 });
}

/** Paste a solid-color test image (waits for canvas paste listener). */
export async function pasteColoredImage(page: Page, hexColor: string): Promise<void> {
  await page.getByTestId('canvas-panel').waitFor({ state: 'visible', timeout: 15_000 });

  await page.evaluate((color) => {
    const canvas = document.createElement('canvas');
    canvas.width = 50;
    canvas.height = 50;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 50, 50);
    const base64 = canvas.toDataURL('image/png').split(',')[1];
    window.dispatchEvent(new CustomEvent('loupe:test:paste', { detail: { base64 } }));
  }, hexColor);

  await page.getByTestId('capture-canvas').waitFor({ state: 'visible', timeout: 15_000 });
}
