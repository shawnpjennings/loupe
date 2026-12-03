import { test, expect } from '../fixtures';

/**
 * lo-l6a0 — Raw Tailwind palette colors (text-/bg-/border-<color>-NNN) violate
 * DESIGN.md (tokens only) and break the four-skin theming. They were swept onto
 * shell-* / priority-* / status-* tokens. This spec is a regression guard: no
 * rendered element in the key views may carry a raw-palette color utility.
 */
const PALETTE_RE =
  '(?:^|\\s)(?:text|bg|border)-(?:red|orange|amber|yellow|lime|green|emerald|teal|' +
  'cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)' +
  '-\\d{2,3}(?:/\\d{1,3})?(?=\\s|$)';

async function rawPaletteOffenders(page: import('@playwright/test').Page): Promise<string[]> {
  return page.evaluate((reSrc) => {
    const re = new RegExp(reSrc);
    const out: string[] = [];
    document.querySelectorAll('*').forEach((el) => {
      const cls = el.getAttribute('class');
      if (cls && re.test(cls)) out.push(cls);
    });
    return out;
  }, PALETTE_RE);
}

test.describe('No raw Tailwind palette colors render [lo-l6a0]', () => {
  test('the capture/detail view uses only design tokens', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
    // the priority selector (a former raw-palette ramp) is in this view
    await expect(page.getByTestId('priority-selector')).toBeVisible();
    expect(await rawPaletteOffenders(page)).toEqual([]);
  });

  test('the list view uses only design tokens', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
    await page.goto('/list');
    await expect(page.getByTestId('list-view')).toBeVisible({ timeout: 20000 });
    expect(await rawPaletteOffenders(page)).toEqual([]);
  });
});
