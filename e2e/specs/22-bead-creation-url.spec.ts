import { test, expect } from '../fixtures';
import { bdDeleteTestBead, bdDeleteByExactTitles } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

const createdBeadIds: string[] = [];
// Titles recorded BEFORE Create is clicked, so a bead whose ID was never
// read (success panel timed out) is still swept in afterAll (lo-ca3w).
const createdTitles: string[] = [];

test.describe('Bead Creation URL [lo-ymr]', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
    await bdDeleteByExactTitles(createdTitles, WORKSPACE_ROOT);
  });

  test('creating a bead does not show dead localhost:3000 link', async ({ page }) => {
    // Ensure workspace is set to loupe
    await fetch(`${BASE_URL}/api/workspace/switch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: WORKSPACE_ROOT }),
    });

    // Load app and wait for form
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 10000 });

    // Fill title with a test bead name
    const title = `E2E url-test ${Date.now()}`;
    createdTitles.push(title);
    await page.getByTestId('issue-title').fill(title);

    // Scroll to Create Bead button and click
    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    const createBtn = page.getByTestId('create-bead');
    await expect(createBtn).toBeVisible();
    await createBtn.click();

    // Wait for success state
    const beadCreated = page.getByTestId('bead-created');
    await expect(beadCreated).toBeVisible({ timeout: 15000 });

    // Get the created bead ID for cleanup
    const beadIdEl = page.getByTestId('created-bead-id');
    await expect(beadIdEl).toBeVisible();
    const beadId = (await beadIdEl.textContent()) || '';
    expect(beadId).toMatch(/^lo-\w+$/);
    createdBeadIds.push(beadId);

    // Assert the success state area does NOT contain 'localhost:3000'
    // (Check only the bead-created section, not the whole page which may have
    // unrelated bead titles mentioning localhost:3000)
    const successText = await beadCreated.innerText();
    expect(successText).not.toContain('localhost:3000');

    // Check if 'open-beads-ui' element exists
    const openBeadsBtn = page.getByTestId('open-beads-ui');
    const openBeadsCount = await openBeadsBtn.count();
    if (openBeadsCount > 0) {
      // Assert it does NOT have href containing 'localhost:3000'
      const href = await openBeadsBtn.getAttribute('href');
      if (href) {
        expect(href).not.toContain('localhost:3000');
      }
    }
    // If 'open-beads-ui' does not exist, that's also acceptable (url field was removed)
  });
});
