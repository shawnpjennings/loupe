import { test, expect } from '../fixtures';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * lo-ei4k — the app footer's BEADS link went to github.com/herbcaudill/beads (a 404,
 * per lo-vvqz) while the README names github.com/gastownhall/beads. The footer now
 * uses the README's repo.
 */
const README = readFileSync(join(__dirname, '..', '..', 'README.md'), 'utf-8');

test.describe("The footer's BEADS link matches the README [lo-ei4k]", () => {
  test('footer BEADS README link points at gastownhall/beads, the repo the README names', async ({
    page,
  }) => {
    expect(README).toContain('https://github.com/gastownhall/beads');
    await page.goto('/');
    const link = page.getByTestId('docs-beads-readme');
    await expect(link).toBeVisible({ timeout: 20_000 });
    await expect(link).toHaveAttribute('href', 'https://github.com/gastownhall/beads#readme');
    await expect(link).toHaveAttribute('target', '_blank');
  });
});
