import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test, expect } from '../fixtures';

/**
 * lo-aimc — SPJ, 2026-12-01: "Somewhere I would like a very large LOUPE ... It doesn't
 * need to take up all the space But it should be bold." Sora 800 caps at the top of the
 * README, light and dark, floating: no registration marks (SPJ 2026-12-03, lo-3naj.12).
 *
 * The wordmark SVGs are outlined paths (no <text>, so GitHub needs no font), referenced
 * from a <picture> that switches on prefers-color-scheme; the <img> keeps alt "Loupe".
 * The browser test renders that <picture> under both color schemes, the way GitHub serves
 * it. Writes only a temp HTML page, removed in afterAll.
 */

const REPO = resolve(__dirname, '../..');
const BRAND = join(REPO, 'docs/brand');
const SVGS = ['loupe-wordmark-dark.svg', 'loupe-wordmark-light.svg'] as const;

function readme(): string {
  return readFileSync(join(REPO, 'README.md'), 'utf8');
}

/** The README's top <picture> block, before any markdown section. */
function pictureBlock(): string {
  const m = readme().match(/<h1>\s*<picture>[\s\S]*?<\/picture>\s*<\/h1>/);
  expect(m, 'README has an <h1><picture> wordmark block').not.toBeNull();
  return m![0];
}

test.describe('README wordmark [lo-aimc]', () => {
  test('both wordmark SVGs exist, are paths only, and carry the brand colors', () => {
    for (const name of SVGS) {
      const file = join(BRAND, name);
      expect(existsSync(file), `${name} exists`).toBe(true);
      const svg = readFileSync(file, 'utf8');
      expect(svg).not.toMatch(/<text[\s>]/);
      expect(svg).toMatch(/<path[^>]+d="M/);
      expect(svg).toContain('<title id="t">Loupe</title>');
      expect(svg).not.toContain('#c8a44a'); // no mustard marks: the wordmark floats (lo-3naj.12)
    }
    expect(readFileSync(join(BRAND, SVGS[0]), 'utf8')).toContain('fill="#e8e2d9"');
    expect(readFileSync(join(BRAND, SVGS[1]), 'utf8')).toContain('fill="#090a0b"');
  });

  test('the README opens with the wordmark <picture>: dark source, light fallback, alt "Loupe"', () => {
    const block = pictureBlock();
    expect(block).toMatch(
      /<source media="\(prefers-color-scheme: dark\)" srcset="docs\/brand\/loupe-wordmark-dark\.svg">/,
    );
    expect(block).toMatch(
      /<img src="docs\/brand\/loupe-wordmark-light\.svg" alt="Loupe" width="\d+">/,
    );
    const body = readme()
      .replace(/^---[\s\S]*?---\n/, '')
      .trimStart();
    expect(body.startsWith('<h1>')).toBe(true);
    // Not full-width: GitHub's README column is ~880-1012px.
    expect(Number(block.match(/width="(\d+)"/)![1])).toBeLessThanOrEqual(520);
  });

  test.describe('rendered', () => {
    let dir = '';
    test.beforeAll(() => {
      dir = mkdtempSync(join(tmpdir(), 'lo-aimc-'));
      // Resolve the README's relative srcs against the repo, as GitHub does.
      writeFileSync(
        join(dir, 'readme-top.html'),
        `<!doctype html><html><head><base href="file://${REPO}/"></head><body style="margin:0">${pictureBlock()}</body></html>`,
      );
    });
    test.afterAll(() => {
      if (dir) rmSync(dir, { recursive: true, force: true });
    });

    for (const [scheme, expected] of [
      ['dark', 'loupe-wordmark-dark.svg'],
      ['light', 'loupe-wordmark-light.svg'],
    ] as const) {
      test(`${scheme} theme shows ${expected}, large and not full-width`, async ({ browser }) => {
        const ctx = await browser.newContext({
          colorScheme: scheme,
          viewport: { width: 1012, height: 400 },
        });
        const page = await ctx.newPage();
        await page.goto(`file://${join(dir, 'readme-top.html')}`);
        const img = page.getByRole('img', { name: 'Loupe' });
        await expect(img).toBeVisible();
        await expect
          .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
          .toBe(true);
        const src = await img.evaluate((el: HTMLImageElement) => el.currentSrc);
        expect(src.endsWith(`/docs/brand/${expected}`)).toBe(true);
        const box = (await img.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(400);
        expect(box.width).toBeLessThan(1012 * 0.6);
        expect(box.height).toBeGreaterThan(120);
        await ctx.close();
      });
    }
  });
});
