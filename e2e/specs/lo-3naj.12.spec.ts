import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test, expect } from '../fixtures';

/**
 * lo-3naj.12 — SPJ 2026-12-03, on the repo page: "which wise guy added yellow frames around
 * the title? The point was for it to float." The README wordmark is the build script's plain
 * variant: LOUPE alone, no mustard corner marks, at the same size as before (same viewBox).
 * Renders the README's <picture> under both color schemes and screenshots it.
 */
const REPO = resolve(__dirname, '../..');
const BRAND = join(REPO, 'docs/brand');
let dir = '';

test.describe('README wordmark floats, no corner marks [lo-3naj.12]', () => {
  test.afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  test('both SVGs carry only the LOUPE ink path, same viewBox as before', () => {
    for (const name of ['loupe-wordmark-dark.svg', 'loupe-wordmark-light.svg']) {
      const svg = readFileSync(join(BRAND, name), 'utf8');
      expect(svg).not.toContain('#c8a44a');
      expect(svg).not.toContain('stroke');
      expect(svg.match(/<path /g)).toHaveLength(1);
      expect(svg).toContain('viewBox="-50.2 -215.4 843 284.4"');
    }
  });

  for (const scheme of ['dark', 'light'] as const) {
    test(`${scheme} README top shows the floating wordmark`, async ({ browser }) => {
      const readme = readFileSync(join(REPO, 'README.md'), 'utf8');
      const block = readme.match(/<h1>\s*<picture>[\s\S]*?<\/picture>\s*<\/h1>/)![0];
      dir = dir || mkdtempSync(join(tmpdir(), 'lo-3naj12-'));
      const page = join(dir, `readme-${scheme}.html`);
      writeFileSync(
        page,
        `<html><body style="margin:24px;background:${scheme === 'dark' ? '#0d1117' : '#ffffff'}">${block.replace(/docs\/brand\//g, `file://${BRAND}/`)}</body></html>`,
      );
      const ctx = await browser.newContext({
        colorScheme: scheme,
        viewport: { width: 1012, height: 360 },
      });
      const p = await ctx.newPage();
      await p.goto(`file://${page}`);
      const img = p.locator('img[alt="Loupe"]');
      await expect(img).toBeVisible();
      await expect
        .poll(() => img.evaluate((el) => (el as HTMLImageElement).currentSrc))
        .toContain(scheme === 'dark' ? 'loupe-wordmark-dark.svg' : 'loupe-wordmark-light.svg');
      expect(await img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      await p.screenshot({ path: test.info().outputPath(`readme-top-${scheme}.png`) });
      await ctx.close();
    });
  }
});
