import { test, expect } from '../fixtures';
import { TEST_WORKSPACE } from '../helpers/test-workspace';
import { join } from 'node:path';
import { existsSync, unlinkSync } from 'node:fs';
import { pasteImageFromFile } from '../helpers/paste-image';
import { resetShellStorage } from '../helpers/reset-shell-storage';

/**
 * lo-jb5u — Saved screenshots were named `bug-<timestamp>.png`, but not every
 * capture is a bug. Renamed the auto-generated prefix to `bead-` so the name
 * reflects what it actually is and is easier to search. This pins the new prefix
 * and guards against the old one creeping back.
 *
 * Cleanup deletes ONLY the exact files this test observed creating (parsed
 * from the markdown link). After lo-jb5u shipped, the user's real captures are
 * ALSO named bead-*, so a prefix-glob rm here deletes real data (lo-so96 — it
 * did, once), and even a dir-snapshot diff can catch a capture the user saves
 * while the spec is mid-run.
 */
const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');
// The suite's own workspace (lo-od5g).
const SCREENSHOT_DIR = join(TEST_WORKSPACE, 'docs', 'ticket_images');

const createdFiles: string[] = [];

test.describe('Saved screenshots use the bead- prefix [lo-jb5u]', () => {
  test.afterAll(() => {
    for (const f of createdFiles) {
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

  test('a saved capture is named bead-<timestamp>.png, not bug-', async ({ page }) => {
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
    expect(linkText).not.toMatch(/\/bug-\d{4}-\d{2}-\d{2}/);
    createdFiles.push(match![1]);

    // The exact file named in the link was written to disk.
    expect(existsSync(join(SCREENSHOT_DIR, match![1]))).toBe(true);
  });
});
