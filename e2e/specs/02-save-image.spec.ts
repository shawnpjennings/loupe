import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { existsSync, unlinkSync } from 'node:fs';
import { pasteImageFromFile } from '../helpers/paste-image';
import { drawOnKonvaStage } from '../helpers/draw-on-canvas';
import { resetShellStorage } from '../helpers/reset-shell-storage';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SCREENSHOT_DIR = join(WORKSPACE_ROOT, 'docs', 'ticket_images');

// Cleanup deletes ONLY the exact files this test observed creating (parsed
// from the markdown link). The user's real captures are named bead-* too
// (lo-jb5u), so a prefix-glob rm here deletes real data (lo-so96), and even a
// dir-snapshot diff can catch a capture the user saves while the spec runs.
const createdFiles: string[] = [];

test.describe('Save Image', () => {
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

  test('saves annotated image to server and shows markdown link', async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');

    // Paste test image
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();

    // Draw an annotation (rect)
    await page.getByTestId('tool-rect').click();
    await drawOnKonvaStage(page, { x: 0.4, y: 0.2 }, { x: 0.7, y: 0.55 });

    // Click Save Images
    const saveBtn = page.getByTestId('save-images');
    await expect(saveBtn).toBeVisible();
    await saveBtn.click();

    // Wait for save to complete — markdown link should appear
    const markdownLink = page.getByTestId('markdown-link');
    await expect(markdownLink).toBeVisible({ timeout: 5000 });

    // Verify the markdown link contains expected format
    const linkText = (await markdownLink.textContent()) ?? '';
    const match = linkText.match(/!\[.*\]\(docs\/ticket_images\/(bead-[^)\s]+\.png)\)/);
    expect(match, `markdown link should name a bead-*.png file, got: ${linkText}`).toBeTruthy();
    createdFiles.push(match![1]);

    // Verify the exact file named in the link was written to disk
    expect(existsSync(join(SCREENSHOT_DIR, match![1]))).toBe(true);
  });
});
