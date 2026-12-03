import { test, expect } from '../fixtures';

/**
 * lo-li2e — after lo-hvep, token colors are color-mix()-based and computed
 * values can serialize as color(srgb r g b) with 0-1 channels. Specs that read
 * computed colors must normalize both forms; lo-uuts' digit-scraper read white
 * as [1,1,1]. This pins the real values the canvas text overlay tokens resolve to.
 */
test('token colors compute to the expected channels in color(srgb …) form [lo-li2e]', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByTestId('recent-issues')).toBeVisible({ timeout: 30_000 });
  const c = await page.evaluate(() => {
    const el = document.createElement('div');
    el.className = 'bg-loupe-bg text-loupe-text';
    document.body.appendChild(el);
    const cs = getComputedStyle(el);
    const out = { bg: cs.backgroundColor, fg: cs.color };
    el.remove();
    const html = getComputedStyle(document.documentElement);
    return {
      ...out,
      bgVar: html.getPropertyValue('--shell-bg').trim(),
      fgVar: html.getPropertyValue('--shell-fg').trim(),
    };
  });
  const toRgb = (color: string): number[] => {
    const srgb = color.match(/color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)/);
    if (srgb) return srgb.slice(1, 4).map((v) => Math.round(Number(v) * 255));
    const hex = color.match(/^#([0-9a-f]{6})$/i);
    if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16));
    return (color.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
  };
  expect(toRgb(c.bg)).toEqual(toRgb(c.bgVar));
  expect(toRgb(c.fg)).toEqual(toRgb(c.fgVar));
});
