import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { pasteImageFromFile } from '../helpers/paste-image';
import {
  bdDeleteTestBead,
  unlinkBeadScreenshots,
  bdDeleteByExactTitles,
} from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const RESET_DELAY_MS = 5000; // matches handleBeadCreated in App.tsx
const RESET_GRACE_MS = 1500; // headroom for the timer + DOM updates

const createdBeadIds: string[] = [];
// Titles recorded BEFORE Create is clicked, so a bead whose ID was never
// read (success panel timed out) is still swept in afterAll (lo-ca3w).
const createdTitles: string[] = [];

/**
 * lo-5k28: after a bead is created, the canvas + saved images + form used
 * to stay on the just-submitted bead until the user manually clicked
 * "New Issue". If they walked away and came back to paste a new screenshot,
 * it appended to stale state — the "delete both" symptom from the bead
 * description.
 *
 * Fix: handleBeadCreated in App.tsx now schedules a 5-second auto-reset
 * via setTimeout. The 5s window lets the user see the success state, copy
 * the bead id, click undo if they want — then everything clears so the
 * next paste starts fresh.
 */
test.describe('lo-5k28: canvas auto-clears after bead creation', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      // Read the bead's screenshot references and delete those exact files
      // BEFORE deleting the bead itself (lo-lp39).
      await unlinkBeadScreenshots(id, WORKSPACE_ROOT);
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
    await bdDeleteByExactTitles(createdTitles, WORKSPACE_ROOT);
  });

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('5s after creation, the canvas is back to empty state', async ({ page }) => {
    test.setTimeout(30_000);

    // Create a minimal bead (title only — no images needed for this test).
    const title = `lo-5k28 auto-reset ${Date.now()}`;
    createdTitles.push(title);
    await page.getByTestId('issue-title').fill(title);

    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.getByTestId('create-bead').click();

    // Success view appears (within ~3s of click).
    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 10_000 });
    const beadId = (await page.getByTestId('created-bead-id').textContent()) || '';
    expect(beadId).toMatch(/^lo-\w+$/);
    createdBeadIds.push(beadId);

    // Wait past the 5s reset window.
    await page.waitForTimeout(RESET_DELAY_MS + RESET_GRACE_MS);

    // After auto-reset: success view is gone, form is back, canvas is empty.
    await expect(page.getByTestId('bead-created')).not.toBeVisible();
    await expect(page.getByTestId('issue-form')).toBeVisible();
    await expect(page.getByTestId('empty-state')).toBeVisible();
  });

  test('a new paste after auto-reset starts a fresh slot, not appended to stale state', async ({
    page,
  }) => {
    test.setTimeout(45_000);

    // Step 1: paste a screenshot, fill title, submit a bead.
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();

    const title1 = `lo-5k28 first ${Date.now()}`;

    createdTitles.push(title1);
    await page.getByTestId('issue-title').fill(title1);
    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.getByTestId('create-bead').click();
    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 10_000 });
    const beadId = (await page.getByTestId('created-bead-id').textContent()) || '';
    createdBeadIds.push(beadId);

    // Step 2: wait past the auto-reset window.
    await page.waitForTimeout(RESET_DELAY_MS + RESET_GRACE_MS);
    await expect(page.getByTestId('empty-state')).toBeVisible();

    // Step 3: paste a NEW screenshot — should start a fresh canvas, not
    // append to the deleted-state slots.
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();

    // The form should be back to empty (title cleared, no createdBead view).
    await expect(page.getByTestId('bead-created')).not.toBeVisible();
    const titleField = page.getByTestId('issue-title');
    await expect(titleField).toHaveValue('');
  });

  test('manual New Issue click cancels the pending auto-reset (no double-reset)', async ({
    page,
  }) => {
    test.setTimeout(30_000);

    // Create a bead.
    const title = `lo-5k28 manual ${Date.now()}`;
    createdTitles.push(title);
    await page.getByTestId('issue-title').fill(title);
    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.getByTestId('create-bead').click();
    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 10_000 });
    const beadId = (await page.getByTestId('created-bead-id').textContent()) || '';
    createdBeadIds.push(beadId);

    // Click "New Issue" immediately (within the 5s window).
    await page.getByTestId('new-issue').click();

    // Form is back, canvas is empty.
    await expect(page.getByTestId('issue-form')).toBeVisible();
    await expect(page.getByTestId('empty-state')).toBeVisible();

    // Type into the new form. Wait past the original 5s window. The form
    // should NOT reset again (the timer was cancelled).
    const newTitle = `lo-5k28 still typing ${Date.now()}`;
    await page.getByTestId('issue-title').fill(newTitle);
    await page.waitForTimeout(RESET_DELAY_MS + RESET_GRACE_MS);
    await expect(page.getByTestId('issue-title')).toHaveValue(newTitle);
  });
});
