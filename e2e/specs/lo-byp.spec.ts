import { test, expect } from '../fixtures';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const createdBeadIds: string[] = [];

test.describe('Edit Bead button on success screen [lo-byp]', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  test('Edit Bead button appears on success screen and opens editor', async ({ page }) => {
    await page.goto('/');

    // Create a bead
    const titleInput = page.getByTestId('issue-title');
    await expect(titleInput).toBeVisible({ timeout: 10000 });
    await titleInput.fill('lo-byp test edit bead button');

    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    const createBtn = page.getByTestId('create-bead');
    await createBtn.click();

    // Wait for success state
    const beadCreated = page.getByTestId('bead-created');
    await expect(beadCreated).toBeVisible({ timeout: 15000 });

    // Get bead ID for cleanup
    const beadIdEl = page.getByTestId('created-bead-id');
    const beadId = (await beadIdEl.textContent()) || '';
    expect(beadId).toMatch(/^lo-\w+$/);
    createdBeadIds.push(beadId);

    // Edit Bead button should be visible
    const editBtn = page.getByTestId('edit-bead');
    await expect(editBtn).toBeVisible();

    // Click Edit Bead — should open the bead editor
    await editBtn.click();

    // The bead editor modal/panel should appear
    const editor = page.getByTestId('bead-editor');
    await expect(editor).toBeVisible({ timeout: 5000 });
  });
});
