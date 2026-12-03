import { test, expect } from '../fixtures';

/**
 * lo-uuts — the canvas text-edit overlay used `bg-loupe-bg/90`. The `/90` opacity
 * modifier is a no-op on our hex CSS-var tokens, so the textarea fell back to the
 * browser's default white background; combined with the (light) token text color
 * that made typed text invisible until commit. Fix: solid `bg-loupe-bg`.
 */
test.describe('Canvas text overlay shows text while typing [lo-uuts]', () => {
  test('the text-edit overlay has a themed (non-white) background with readable text', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('reset-btn')).toBeVisible({ timeout: 20000 });

    // push an image onto the canvas
    await page.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = 400;
      c.height = 300;
      c.getContext('2d')!.fillRect(0, 0, 400, 300);
      const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b!), 'image/png'));
      await fetch('/api/canvas/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'image/png' },
        body: await blob.arrayBuffer(),
      });
    });

    const canvas = page.locator('[data-testid="canvas-panel"] canvas').last();
    await expect(canvas).toBeVisible({ timeout: 10000 });

    // pick the text tool, then click the canvas to start a text annotation
    await page.getByTestId('tool-text').click();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);

    const overlay = page.getByTestId('text-edit-overlay');
    await expect(overlay).toBeVisible({ timeout: 10000 });
    await overlay.fill('test');

    const style = await overlay.evaluate((el) => {
      const cs = getComputedStyle(el);
      // Token colors are color-mix()-based since lo-hvep, so computed values may
      // serialize as color(srgb r g b) (0-1 channels) as well as rgb() (lo-li2e).
      const lum = (color: string) => {
        const srgb = color.match(/color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)/);
        const m = srgb
          ? srgb.slice(1, 4).map((v) => Number(v) * 255)
          : (color.match(/[\d.]+/g) || ['0', '0', '0']).map(Number);
        return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2];
      };
      return {
        bg: cs.backgroundColor,
        contrast: Math.abs(lum(cs.backgroundColor) - lum(cs.color)),
      };
    });

    // regression guard: overlay is no longer the UA default white box
    expect(style.bg).not.toBe('rgb(255, 255, 255)');
    // text and background are clearly distinguishable while typing
    expect(style.contrast).toBeGreaterThan(80);
    await expect(overlay).toHaveValue('test');
  });
});
