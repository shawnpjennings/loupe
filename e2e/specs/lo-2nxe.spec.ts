import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { existsSync, readdirSync, unlinkSync } from 'node:fs';
import { pasteColoredImage } from '../helpers/paste-image';
import { resetShellStorage } from '../helpers/reset-shell-storage';
import { bdShowJson, bdDeleteTestBead, bdDeleteByExactTitles } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-2nxe — a new annotated canvas image was silently dropped on Create
 * whenever savedImages was already non-empty.
 *
 * Create auto-saved the canvas only `if (hasCanvasImage && savedImages.length === 0)`,
 * using the collection as a proxy for "this image is already saved". Any other
 * source of a saved image — a form upload, or an explicit Ctrl+S of a *different*
 * slot — made the guard false, so the image actually on the canvas was never
 * flattened, never written to disk, and never attached. The fix keys the
 * decision on the active SLOT (shouldAutoSaveCanvas), not the collection.
 *
 * The bead's original repro ran through 'New related bead'; lo-odpp has since
 * made that path clear savedImages, so this pins the still-live route:
 * save one image, then put a second, different one on the canvas.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SCREENSHOT_DIR = join(WORKSPACE_ROOT, 'docs', 'ticket_images');

const createdBeadIds: string[] = [];
// Titles recorded BEFORE Create is clicked, so a bead whose ID was never
// read (success panel timed out) is still swept in afterAll (lo-ca3w).
const createdTitles: string[] = [];
/** Files that appeared during the run — deleted by exact name, never by glob (lo-so96). */
let beforeFiles: string[] = [];

function listScreenshots(): string[] {
  return existsSync(SCREENSHOT_DIR) ? readdirSync(SCREENSHOT_DIR).sort() : [];
}

function newFilesSince(before: string[]): string[] {
  return listScreenshots().filter((f) => !before.includes(f));
}

test.describe('Unsaved canvas image survives Create when another image is saved [lo-2nxe]', () => {
  test.beforeAll(() => {
    beforeFiles = listScreenshots();
  });

  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
    await bdDeleteByExactTitles(createdTitles, WORKSPACE_ROOT);
    // Snapshot-diff cleanup: remove exactly what this spec's runs added, even
    // if a failure left a file unattached to any bead.
    for (const name of newFilesSince(beforeFiles)) {
      try {
        unlinkSync(join(SCREENSHOT_DIR, name));
      } catch {
        /* best effort */
      }
    }
  });

  test('a second, unsaved canvas image is saved and attached alongside the first', async ({
    page,
  }) => {
    const before = listScreenshots();

    await resetShellStorage(page);
    await page.goto('/');

    // Image 1 → canvas, then explicitly saved (Ctrl+S) so savedImages is non-empty.
    await pasteColoredImage(page, '#ff0000');
    await page.keyboard.press('Control+s');
    await expect(page.getByTestId('screenshot-chip-0')).toBeVisible({ timeout: 15000 });

    // Image 2 → a new, still-unsaved slot. This is what used to be dropped.
    await pasteColoredImage(page, '#0000ff');

    const title = `lo-2nxe two images ${Date.now()}`;
    createdTitles.push(title);
    await page.getByTestId('issue-title').fill(title);
    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.getByTestId('create-bead').click();

    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 15000 });
    const beadId = (await page.getByTestId('created-bead-id').textContent())?.trim() || '';
    expect(beadId).toMatch(/^lo-\w+$/);
    createdBeadIds.push(beadId);

    // Both images reached disk — one per slot, no duplicate of the saved one.
    const added = newFilesSince(before);
    expect(added).toHaveLength(2);

    // Both are attached to the created bead.
    const bead = await bdShowJson(beadId, WORKSPACE_ROOT);
    const desc = String(bead.description ?? '');
    const links = [...desc.matchAll(/docs\/ticket_images\/(bead-[^)\s]+\.png)/g)].map((m) => m[1]);
    expect(links.sort()).toEqual([...added].sort());
    expect(new Set(links).size).toBe(2);
  });

  test('an already-saved canvas image is not attached twice', async ({ page }) => {
    const before = listScreenshots();

    await resetShellStorage(page);
    await page.goto('/');

    // One image, explicitly saved, and NOT replaced — create must not re-save it.
    await pasteColoredImage(page, '#00ff00');
    await page.keyboard.press('Control+s');
    await expect(page.getByTestId('screenshot-chip-0')).toBeVisible({ timeout: 15000 });

    const title = `lo-2nxe no duplicate ${Date.now()}`;
    createdTitles.push(title);
    await page.getByTestId('issue-title').fill(title);
    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.getByTestId('create-bead').click();

    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 15000 });
    const beadId = (await page.getByTestId('created-bead-id').textContent())?.trim() || '';
    expect(beadId).toMatch(/^lo-\w+$/);
    createdBeadIds.push(beadId);

    const added = newFilesSince(before);
    expect(added).toHaveLength(1);

    const bead = await bdShowJson(beadId, WORKSPACE_ROOT);
    const desc = String(bead.description ?? '');
    const links = [...desc.matchAll(/docs\/ticket_images\/(bead-[^)\s]+\.png)/g)].map((m) => m[1]);
    expect(links).toEqual(added);
  });
});
