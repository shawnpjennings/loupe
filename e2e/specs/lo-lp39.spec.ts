import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { existsSync, readdirSync } from 'node:fs';
import { pasteImageFromFile } from '../helpers/paste-image';
import { resetShellStorage } from '../helpers/reset-shell-storage';
import {
  bdDeleteTestBead,
  unlinkBeadScreenshots,
  bdDeleteByExactTitles,
} from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-lp39 — creating a bead with a pasted canvas image saves a
 * bead-<timestamp>.png server-side (attach-on-create). Specs that only
 * deleted their test bead leaked that file — 2 per full suite run. This pins
 * the fixed lifecycle: unlinkBeadScreenshots() removes exactly the created
 * bead's screenshots and restores docs/ticket_images to its pre-test state.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SCREENSHOT_DIR = join(WORKSPACE_ROOT, 'docs', 'ticket_images');
const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');

const createdBeadIds: string[] = [];
// Titles recorded BEFORE Create is clicked, so a bead whose ID was never
// read (success panel timed out) is still swept in afterAll (lo-ca3w).
const createdTitles: string[] = [];

function listScreenshots(): string[] {
  return existsSync(SCREENSHOT_DIR) ? readdirSync(SCREENSHOT_DIR).sort() : [];
}

test.describe('Attach-on-create leaves no screenshot residue [lo-lp39]', () => {
  test.afterAll(async () => {
    // Backstop — the test already cleaned up on the happy path.
    for (const id of createdBeadIds) {
      await unlinkBeadScreenshots(id, WORKSPACE_ROOT);
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
    await bdDeleteByExactTitles(createdTitles, WORKSPACE_ROOT);
  });

  test('create-with-image saves a file; unlinkBeadScreenshots restores the dir', async ({
    page,
  }) => {
    const before = listScreenshots();

    await resetShellStorage(page);
    await page.goto('/');
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();

    const title = `lo-lp39 residue check ${Date.now()}`;
    createdTitles.push(title);
    await page.getByTestId('issue-title').fill(title);
    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.getByTestId('create-bead').click();

    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 15000 });
    const beadId = (await page.getByTestId('created-bead-id').textContent()) || '';
    expect(beadId).toMatch(/^lo-\w+$/);
    createdBeadIds.push(beadId);

    // The create saved this bead's screenshot(s) into the shared dir.
    const during = listScreenshots();
    const added = during.filter((f) => !before.includes(f));
    expect(added.length).toBeGreaterThan(0);
    expect(added.every((f) => f.startsWith('bead-'))).toBe(true);

    // Exact cleanup (read refs from the bead, then delete bead) restores the dir.
    await unlinkBeadScreenshots(beadId, WORKSPACE_ROOT);
    await bdDeleteTestBead(beadId, WORKSPACE_ROOT);
    createdBeadIds.length = 0;
    expect(listScreenshots()).toEqual(before);
  });
});
