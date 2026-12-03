import { test, expect } from '../fixtures';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-9sws — "New Related Bead" pre-fills the related chip, but it vanished a few
 * seconds later. Root cause: handleBeadCreated arms a 5s timer that bumps
 * formResetKey and remounts IssueForm; clicking "New Related Bead" did not cancel
 * that timer, so the remount wiped the pre-filled related bead.
 *
 * This spec creates a bead, clicks New Related Bead, then waits PAST the 5s
 * auto-reset window and asserts the related chip is still present.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const createdBeadIds: string[] = [];

test.describe('lo-9sws — related bead survives post-creation auto-reset', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  test('related chip persists past the 5s auto-reset timer', async ({ page }) => {
    await page.goto('/');

    const titleInput = page.getByTestId('issue-title');
    await expect(titleInput).toBeVisible({ timeout: 10000 });
    await titleInput.fill('lo-9sws parent bead');

    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.getByTestId('create-bead').click();

    const beadCreated = page.getByTestId('bead-created');
    await expect(beadCreated).toBeVisible({ timeout: 15000 });
    const beadId = (await page.getByTestId('created-bead-id').textContent()) || '';
    expect(beadId).toMatch(/^lo-\w+$/);
    createdBeadIds.push(beadId);

    // Click "New Related Bead" — pre-fills the just-created bead as a related chip.
    await page.getByTestId('new-related-bead').click();
    await expect(page.getByTestId('issue-form')).toBeVisible();
    const chip = page.getByTestId(`bead-chip-${beadId}`);
    await expect(chip).toBeVisible();

    // The bug: the pending 5s auto-reset timer remounts the form and wipes the
    // chip. Wait past that window and assert the chip is STILL there.
    await page.waitForTimeout(6500);
    await expect(chip).toBeVisible();
    // Form was not remounted/cleared out from under the user.
    await expect(page.getByTestId('issue-form')).toBeVisible();
  });
});
