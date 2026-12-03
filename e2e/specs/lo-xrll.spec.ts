import { test, expect } from '../fixtures';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-xrll — after creating a bead, the "Bead created" panel lingered: leaving
 * the page (viewing another bead, or a route change) and then clicking the
 * header "New Bead" button used to drop you back on the Created panel instead
 * of a fresh capture form. The 4-panel redesign fixed this — handleNewBead
 * bumps formResetKey, which remounts IssueForm and clears the createdBead state.
 *
 * This spec guards that behavior: header "New Bead" always lands on the fresh
 * capture form, never the stale Created panel.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const createdBeadIds: string[] = [];

test.describe('lo-xrll — header New Bead returns to a fresh capture form', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  test('after creating a bead and leaving, header "New Bead" shows the fresh form, not the Created panel', async ({
    page,
  }) => {
    await page.goto('/');
    const titleInput = page.getByTestId('issue-title');
    await expect(titleInput).toBeVisible({ timeout: 15000 });

    // Create a bead → the "Bead created" success panel appears.
    await titleInput.fill('lo-xrll capture subject');
    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.getByTestId('create-bead').click();
    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 15000 });
    const beadId = (await page.getByTestId('created-bead-id').textContent()) || '';
    expect(beadId).toMatch(/^lo-\w+$/);
    createdBeadIds.push(beadId);

    // Leave the Created panel by viewing an existing bead (opens the editor).
    const anyRow = page.locator('[data-testid^="issue-"]').first();
    await expect(anyRow).toBeVisible({ timeout: 15000 });
    await anyRow.click();
    await expect(page.getByTestId('bead-editor')).toBeVisible({ timeout: 15000 });

    // Click the header "New Bead" button.
    await page.getByTestId('create-bead-btn').click();

    // It must land on the fresh capture form — not the lingering Created panel.
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('bead-created')).not.toBeVisible();
    await expect(page.getByTestId('bead-editor')).not.toBeVisible();
    // Fresh form: title is empty.
    await expect(page.getByTestId('issue-title')).toHaveValue('');
  });
});
