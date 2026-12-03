import { test, expect } from '../fixtures';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resetShellStorage } from '../helpers/reset-shell-storage';

/**
 * lo-xhai items 2–3 (the rest moved to a roadmap bead by SPJ's 2026-12-02 burn-down):
 *  2. the footer's "? SHORTCUTS" could not be clicked, and `?` did nothing when a text
 *     field had focus (after a reload the New Bead title does);
 *  3. the overlay left out shortcuts the README and the search box name ('/' search) and
 *     the canvas has (N, B), and the README named one that doesn't exist (Ctrl+Shift+Q).
 * The overlay is now the list: every canvas tool key is in it, and the README's table
 * names exactly the same keys.
 */
const ROOT = join(__dirname, '..', '..');

function readmeShortcutKeys(): string[] {
  const md = readFileSync(join(ROOT, 'README.md'), 'utf-8');
  const section = md.split('## Keyboard Shortcuts')[1].split('\n## ')[0];
  return section
    .split('\n')
    .filter((l) => l.startsWith('| `'))
    .flatMap((l) => [...l.split('|')[1].matchAll(/`([^`]+)`/g)].map((m) => m[1]))
    .flatMap((k) => k.split(' '))
    .map((k) => k.trim())
    .filter(Boolean)
    .sort();
}

function toolShortcutKeys(): string[] {
  const src = readFileSync(
    join(ROOT, 'client', 'src', 'components', 'CaptureCanvas', 'types.ts'),
    'utf-8',
  );
  const block = src.split('TOOL_SHORTCUTS')[1].split('};')[0];
  return [...block.matchAll(/^\s*(\w):/gm)].map((m) => m[1].toUpperCase());
}

test.describe('Shortcuts: reachable, complete, and the same as the README [lo-xhai]', () => {
  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
    await expect(page.getByTestId('footer-shortcuts')).toBeVisible({ timeout: 20_000 });
  });

  test('the footer SHORTCUTS hint is a button that opens the overlay; Escape closes it', async ({
    page,
  }) => {
    await page.getByTestId('footer-shortcuts').click();
    await expect(page.getByTestId('shortcuts-overlay')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('shortcuts-overlay')).toHaveCount(0);
  });

  test('? opens the overlay from the page, and not while typing in a text field', async ({
    page,
  }) => {
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('?');
    await expect(page.getByTestId('shortcuts-overlay')).toBeVisible();
    await page.keyboard.press('?');
    await expect(page.getByTestId('shortcuts-overlay')).toHaveCount(0);

    const title = page.getByTestId('issue-title');
    await title.click();
    await page.keyboard.type('why?');
    await expect(title).toHaveValue('why?');
    await expect(page.getByTestId('shortcuts-overlay')).toHaveCount(0);
  });

  test('the overlay lists every canvas tool key, / search and paste, and matches the README table', async ({
    page,
  }) => {
    await page.getByTestId('footer-shortcuts').click();
    const rows = page.getByTestId('shortcut-row');
    const keys = (
      await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-keys') ?? ''))
    )
      .flatMap((k) => k.split(' '))
      .filter(Boolean)
      .sort();

    for (const k of toolShortcutKeys()) expect(keys, `tool key ${k}`).toContain(k);
    for (const k of ['/', 'Ctrl+V', 'Ctrl+K', 'Ctrl+Enter', 'Ctrl+S', '?', 'Escape', 'F11']) {
      expect(keys, k).toContain(k);
    }
    expect(keys).not.toContain('Ctrl+Shift+Q');
    expect(readmeShortcutKeys()).toEqual(keys);

    // '/' really focuses the List search.
    await page.keyboard.press('Escape');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('/');
    await expect(page.getByPlaceholder(/Search beads/)).toBeFocused();
  });
});
