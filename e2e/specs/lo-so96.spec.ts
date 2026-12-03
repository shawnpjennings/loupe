import { test, expect } from '../fixtures';
import { TEST_WORKSPACE } from '../helpers/test-workspace';
import { join } from 'node:path';
import { copyFileSync, existsSync, unlinkSync } from 'node:fs';
import { pasteImageFromFile } from '../helpers/paste-image';
import { resetShellStorage } from '../helpers/reset-shell-storage';

/**
 * lo-so96 — spec cleanup once deleted the user's real bead-*.png captures:
 * after lo-jb5u renamed captures from bug-* to bead-*, the "remove test
 * artifacts" prefix-glob in two specs matched every real capture and wiped 12
 * of them. Cleanup must touch only files a test itself created.
 *
 * This spec plants a sentinel posing as a pre-existing user capture, exercises
 * the same save-image flow those specs exercise, and asserts the sentinel is
 * still there afterward.
 */
const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');
// The suite's own workspace (lo-od5g).
const SCREENSHOT_DIR = join(TEST_WORKSPACE, 'docs', 'ticket_images');
// Clearly-fake timestamp so it can never collide with a real capture.
const SENTINEL = 'bead-1999-01-01-00-00-00-lo-so96-sentinel.png';

const createdFiles: string[] = [];

test.describe("Spec cleanup never deletes the user's bead-* captures [lo-so96]", () => {
  test.beforeAll(() => {
    copyFileSync(FIXTURE, join(SCREENSHOT_DIR, SENTINEL));
  });

  test.afterAll(() => {
    for (const f of [...createdFiles, SENTINEL]) {
      const p = join(SCREENSHOT_DIR, f);
      if (existsSync(p)) {
        try {
          unlinkSync(p);
        } catch {
          /* best effort */
        }
      }
    }
  });

  test('a pre-existing bead-* capture survives the save-image flow', async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();

    await page.getByTestId('save-images').click();
    const markdownLink = page.getByTestId('markdown-link');
    await expect(markdownLink).toBeVisible({ timeout: 5000 });

    const linkText = (await markdownLink.textContent()) ?? '';
    const match = linkText.match(/docs\/ticket_images\/(bead-[^)\s]+\.png)/);
    expect(match, `markdown link should name a bead-*.png file, got: ${linkText}`).toBeTruthy();
    createdFiles.push(match![1]);

    // The save created its own file AND left the "user's" capture alone.
    expect(existsSync(join(SCREENSHOT_DIR, match![1]))).toBe(true);
    expect(existsSync(join(SCREENSHOT_DIR, SENTINEL))).toBe(true);
  });
});
