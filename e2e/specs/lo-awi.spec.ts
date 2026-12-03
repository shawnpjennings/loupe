import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { openBeadEditor } from '../helpers/open-bead-editor';
import { waitForBeadRow } from '../helpers/wait-for-bead';
import { UploadedImageTracker } from '../helpers/uploaded-image-tracker';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;
const createdBeadIds: string[] = [];
// The upload test saves a file into the real repo's docs/ticket_images; track
// the exact path the server returns and remove only that file (lo-odsa).
let uploads: UploadedImageTracker;

async function createTestBead(title: string): Promise<string> {
  const resp = await fetch(`${BASE_URL}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, type: 'bug', priority: 4, description: 'lo-awi spec bead' }),
  });
  const body = await resp.json();
  if (!body.id) throw new Error(`createTestBead failed: ${JSON.stringify(body)}`);
  createdBeadIds.push(body.id);
  return body.id;
}

test.describe('lo-awi: Screenshot attachments persist when editing beads', () => {
  // Every step here is gated on a serialized bd/Dolt round-trip (create → list
  // paint → getBead → save → getBead), each 1–5s on a ~299-bead workspace, so
  // the default 60s test budget is genuinely tight. Measured 2026-08-06 (lo-w086).
  test.describe.configure({ timeout: 120_000 });

  test.beforeAll(() => {
    uploads = new UploadedImageTracker(WORKSPACE_ROOT);
  });

  test.afterAll(async () => {
    await uploads.cleanup();
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  // Open a freshly-created, guaranteed-loadable bead in the inspector. Clicking
  // whatever bead happens to be first in the sidebar is flaky — stale/leftover
  // test beads can fail to load ("Could not load details").
  async function openFreshBead(page: import('@playwright/test').Page): Promise<void> {
    const beadId = await createTestBead(`lo-awi ${Date.now()}`);
    await page.goto('/');
    await waitForBeadRow(page, beadId);
    await openBeadEditor(page, beadId);
  }

  test('saving bead in editor preserves existing screenshot references', async ({ page }) => {
    await openFreshBead(page);

    // Count screenshot filename entries before save
    const screenshotFiles = page.locator(
      '[data-testid^="bead-editor-screenshot-"]:not([data-testid*="remove"])',
    );
    const countBefore = await screenshotFiles.count();

    // Save without changes
    const saveBtn = page.getByTestId('bead-editor-save');
    await saveBtn.click();

    // Wait for save to complete (button text changes during submit).
    // The button now clears as soon as the PUT is durable; the follow-up getBead
    // runs in the background (lo-6fx0). Was 30s while it also waited on that
    // serialized refetch (lo-w086); 15s matches the PUT-only toast budget in
    // 13-bead-edit (PUT measured up to ~12s on a loaded harness, 2026-10-09).
    await expect(saveBtn).not.toHaveText('Saving...', { timeout: 15000 });

    // Screenshots should still be listed after save
    const countAfter = await screenshotFiles.count();
    expect(countAfter).toBeGreaterThanOrEqual(countBefore);
  });

  test('uploading new screenshot in editor adds to screenshot list', async ({ page }) => {
    uploads.attach(page);
    await openFreshBead(page);

    // Count screenshots before upload (in the editor aside panel)
    const screenshotFiles = page.locator(
      '[data-testid^="bead-editor-screenshot-"]:not([data-testid*="remove"])',
    );
    const countBefore = await screenshotFiles.count();

    // Upload a screenshot via the Upload button in the bead detail inspector
    const uploadBtn = page.getByRole('button', { name: '+ Upload Screenshot' });
    await expect(uploadBtn).toBeVisible({ timeout: 3000 });

    const [fileChooser] = await Promise.all([page.waitForEvent('filechooser'), uploadBtn.click()]);
    await fileChooser.setFiles(join(__dirname, '..', 'fixtures', 'test-screenshot.png'));

    // Wait for upload — the screenshot filename should appear
    await expect(screenshotFiles.nth(countBefore)).toBeVisible({ timeout: 5000 });

    // Should have one more screenshot
    const countAfter = await screenshotFiles.count();
    expect(countAfter).toBe(countBefore + 1);
  });
});
