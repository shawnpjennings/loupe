import { test, expect } from '../fixtures';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * lo-9efn — QuickBead.tsx was dead code (imported nowhere; 06-quick-bead.spec
 * asserts the feature is gone). Deleted. 06-quick-bead.spec stays as the
 * user-facing regression guard; this spec guards the source.
 */
const CLIENT_SRC = join(__dirname, '..', '..', 'client', 'src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? sourceFiles(p) : /\.(tsx?|css)$/.test(name) ? [p] : [];
  });
}

test('QuickBead is gone from source and from the UI [lo-9efn]', async ({ page }) => {
  expect(existsSync(join(CLIENT_SRC, 'components', 'QuickBead.tsx'))).toBe(false);
  const refs = sourceFiles(CLIENT_SRC).filter((f) =>
    readFileSync(f, 'utf-8').includes('QuickBead'),
  );
  expect(refs).toEqual([]);

  await page.goto('/');
  await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press('Control+Shift+Q');
  await page.waitForTimeout(500);
  await expect(page.getByTestId('quick-bead-modal')).toHaveCount(0);
});
