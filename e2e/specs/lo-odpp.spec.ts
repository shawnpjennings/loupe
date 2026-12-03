import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { existsSync, readdirSync, unlinkSync } from 'node:fs';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { pasteImageFromFile } from '../helpers/paste-image';
import { resetShellStorage } from '../helpers/reset-shell-storage';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-odpp (decision B) — Creating a "new related bead" used to keep the previous
 * bead's image on the canvas AND re-attach it to the new bead, so a stale image
 * read as belonging to the new bead. Decision B: start the related bead with a
 * FRESH canvas, attach nothing — reach the original's image via the related
 * link. This verifies the canvas clears (the image is not carried over).
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SCREENSHOT_DIR = join(WORKSPACE_ROOT, 'docs', 'ticket_images');
const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');

const createdBeadIds: string[] = [];
let preExistingBead = new Set<string>();

function listBead(): Set<string> {
  if (!existsSync(SCREENSHOT_DIR)) return new Set();
  return new Set(readdirSync(SCREENSHOT_DIR).filter((f) => f.startsWith('bead-')));
}

test.describe("'New related bead' starts a fresh canvas [lo-odpp]", () => {
  test.beforeAll(() => {
    preExistingBead = listBead();
  });

  test.afterAll(async () => {
    for (const id of createdBeadIds) await bdDeleteTestBead(id, WORKSPACE_ROOT);
    // Delete ONLY the bead-*.png files this test created — never pre-existing
    // ones (which, after lo-jb5u, can be the user's real screenshots).
    for (const f of listBead()) {
      if (!preExistingBead.has(f)) {
        try {
          unlinkSync(join(SCREENSHOT_DIR, f));
        } catch {
          /* best effort */
        }
      }
    }
  });

  test('after creating a bead with an image, New Related Bead clears the canvas', async ({
    page,
  }) => {
    await resetShellStorage(page);
    await page.goto('/');

    // Paste an image — the canvas now holds it.
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();

    // Create the bead (image is attached to THIS original bead).
    await page.getByTestId('issue-title').fill('lo-odpp related-bead canvas test');
    await page.getByTestId('create-bead').click();
    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 15000 });
    const id = (await page.getByTestId('created-bead-id').textContent())?.trim();
    if (id) createdBeadIds.push(id);

    // New Related Bead → fresh canvas, the prior image is NOT carried (decision B).
    await page.getByTestId('new-related-bead').click();
    await expect(page.getByTestId('capture-canvas')).toHaveCount(0);
    await expect(page.getByTestId('upload-screenshot-canvas')).toBeVisible();
  });
});
