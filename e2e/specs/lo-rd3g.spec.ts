import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { bdShowJson, bdDeleteTestBead, cleanupScreenshots } from '../helpers/bd-helpers';
import { waitForBeadRow } from '../helpers/wait-for-bead';
import { waitForScreenshotPersisted } from '../helpers/wait-for-screenshot-persist';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-rd3g: BeadEditor auto-persists screenshot attach to bead description.
 *
 * Before this fix, addScreenshot() saved the file to disk and updated local
 * React state, but never wrote the image markdown link into the bead's
 * description until the user clicked "Save Changes". If the user navigated
 * away first, the file was orphaned on disk forever.
 *
 * This spec verifies that uploading a screenshot via the file picker writes
 * the image markdown into the bead description WITHOUT requiring a save.
 */

// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

const createdBeadIds: string[] = [];

async function createTestBead(title: string): Promise<string> {
  const resp = await fetch(`${BASE_URL}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      type: 'bug',
      priority: 4,
      description: 'Test bead for lo-rd3g auto-persist spec',
    }),
  });
  const body = await resp.json();
  if (!body.id) throw new Error(`createTestBead failed: ${JSON.stringify(body)}`);
  createdBeadIds.push(body.id);
  return body.id;
}

test.describe('lo-rd3g: auto-persist screenshot to bead description', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
    cleanupScreenshots(WORKSPACE_ROOT, ['test-screenshot-', 'test-screenshot.png']);
  });

  test('uploading a screenshot writes image markdown into bead description without Save Changes', async ({
    page,
  }) => {
    const beadId = await createTestBead(`lo-rd3g auto-persist ${Date.now()}`);

    await page.goto('/');
    await waitForBeadRow(page, beadId);
    await page.getByTestId(`issue-${beadId}`).click();

    const editor = page.getByTestId('bead-editor');
    await expect(editor).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('bead-editor-title')).not.toHaveValue('', { timeout: 15_000 });

    // Pre-condition: server description has no image markdown yet.
    const before = await bdShowJson(beadId, WORKSPACE_ROOT);
    expect(String(before.description ?? '')).not.toMatch(/!\[[^\]]*\]\([^)]+\)/);

    // Upload via the BeadEditor's file input. We do NOT click "Save Changes".
    await page.locator('[data-testid="bead-editor-file-input"]').setInputFiles(FIXTURE);

    await waitForScreenshotPersisted(page, beadId, WORKSPACE_ROOT);

    const after = await bdShowJson(beadId, WORKSPACE_ROOT);
    expect(String(after.description ?? '')).toMatch(/!\[[^\]]*\]\(docs\/ticket_images\/[^)]+\)/);
  });
});
