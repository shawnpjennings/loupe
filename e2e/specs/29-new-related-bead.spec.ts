import { test, expect } from '../fixtures';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const createdBeadIds: string[] = [];

test.describe('New Related Bead [lo-dir]', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  test('creates a bead then clicking New Related Bead pre-fills related beads field', async ({
    page,
  }) => {
    await page.goto('/');

    // Fill title and create a bead
    const titleInput = page.getByTestId('issue-title');
    await expect(titleInput).toBeVisible({ timeout: 10000 });
    await titleInput.fill('lo-dir test parent bead');

    // Scroll to create button and click
    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    const createBtn = page.getByTestId('create-bead');
    await createBtn.click();

    // Wait for success state
    const beadCreated = page.getByTestId('bead-created');
    await expect(beadCreated).toBeVisible({ timeout: 15000 });

    // Get the created bead ID
    const beadIdEl = page.getByTestId('created-bead-id');
    const beadId = (await beadIdEl.textContent()) || '';
    expect(beadId).toMatch(/^lo-\w+$/);
    createdBeadIds.push(beadId);

    // Click "New Related Bead"
    await page.getByTestId('new-related-bead').click();

    // Form should be back (not success state)
    await expect(page.getByTestId('issue-form')).toBeVisible();
    await expect(page.getByTestId('bead-created')).not.toBeVisible();

    // Related Beads is a chip input now — the parent bead appears as a chip,
    // not as the text-input value.
    await expect(page.getByTestId(`bead-chip-${beadId}`)).toBeVisible();

    // Title should be blank (form reset)
    await expect(page.getByTestId('issue-title')).toHaveValue('');
  });
});
