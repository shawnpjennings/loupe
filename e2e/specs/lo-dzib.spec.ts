import { test, expect } from '../fixtures';
import { bdDeleteTestBead, bdShowJson } from '../helpers/bd-helpers';
import { waitForBeadRow } from '../helpers/wait-for-bead';
import { openBeadEditor } from '../helpers/open-bead-editor';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-dzib — adding a related bead in edit mode didn't persist. The input works
 * (a chip appears), but BeadEditor's BeadChips/LabelChips onChange did not set
 * formTouchedRef. When the getBead response lands AFTER the user adds a chip
 * (common on the slow cold `bd` path), the load effect's `if (!formTouchedRef)`
 * block overwrote relatedBeads back to server state, so the save sent nothing.
 *
 * Real-world path: the bead is opened from the sidebar, then a slow getBead lands.
 *
 * Updated for lo-6mlu (2026-11-26): the form is now read-only until the bead's
 * detail loads, so a chip can no longer be added inside the race window (an edit
 * there also kept description/AC/labels from loading, and the next Save blanked
 * them). The spec now checks the related input is disabled during the delayed
 * getBead, then adds the chip after the load and verifies it persists on save.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;
const createdBeadIds: string[] = [];

async function createTestBead(title: string): Promise<string> {
  const resp = await fetch(`${BASE_URL}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, type: 'bug', priority: 2, description: 'lo-dzib spec' }),
  });
  const body = await resp.json();
  createdBeadIds.push(body.id);
  return body.id;
}

test.describe('lo-dzib — related beads add + persist in edit mode', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  test('related input waits out a slow load; a related bead added then persists on save', async ({
    page,
  }) => {
    const targetId = await createTestBead('lo-dzib related target');
    const subjectId = await createTestBead('lo-dzib edit subject');

    await page.goto('/');
    await waitForBeadRow(page, subjectId);

    // Force the clobber window: delay the editor's getBead, leave PUT untouched.
    await page.route(`**/api/issues/${subjectId}`, async (route) => {
      if (route.request().method() === 'GET') {
        await new Promise((r) => setTimeout(r, 1500));
      }
      await route.continue();
    });

    // Open from the sidebar — title seeds from the list preview immediately.
    await openBeadEditor(page, subjectId);
    const editor = page.getByTestId('bead-editor');

    // During the getBead delay the related input is read-only (lo-6mlu).
    const relInput = editor.getByTestId('related-beads');
    const loaded = page.waitForResponse(
      (resp) =>
        resp.url().includes(`/api/issues/${subjectId}`) &&
        resp.request().method() === 'GET' &&
        resp.ok(),
      { timeout: 20000 },
    );
    await expect(relInput).toBeDisabled();
    await loaded;

    // After the load, add the related bead.
    await expect(relInput).toBeEnabled({ timeout: 10000 });
    await relInput.fill(targetId);
    await relInput.press('Enter');
    const chip = editor.getByTestId(`bead-chip-${targetId}`);
    await expect(chip).toBeVisible();

    // Save and confirm persistence on the server.
    await page.getByTestId('bead-editor-save').click();
    await expect(page.getByTestId('bead-editor-toast')).toBeVisible({ timeout: 15000 });

    const bead = await bdShowJson(subjectId, WORKSPACE_ROOT);
    const deps =
      (bead.dependencies as Array<{ id: string; dependency_type: string }> | undefined) ?? [];
    const relatedIds = deps.filter((d) => d.dependency_type === 'related').map((d) => d.id);
    expect(relatedIds).toContain(targetId);
  });
});
