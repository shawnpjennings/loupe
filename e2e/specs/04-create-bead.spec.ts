import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { pasteImageFromFile } from '../helpers/paste-image';
import { drawOnKonvaStage } from '../helpers/draw-on-canvas';
import {
  bdShowJson,
  bdDeleteTestBead,
  unlinkBeadScreenshots,
  bdDeleteByExactTitles,
} from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;

/** Track bead IDs created during tests so we can clean up. */
const createdBeadIds: string[] = [];
// Titles recorded BEFORE Create is clicked, so a bead whose ID was never
// read (success panel timed out) is still swept in afterAll (lo-ca3w).
const createdTitles: string[] = [];

test.describe('Create Bead — Full Flow', () => {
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

  test('full flow: paste, annotate, save, fill form, create bead', async ({ page }) => {
    // 1. Paste test image
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();

    // 2. Draw a rectangle annotation
    await page.getByTestId('tool-rect').click();
    await drawOnKonvaStage(page, { x: 0.4, y: 0.2 }, { x: 0.7, y: 0.55 });

    // 3. Save images
    const saveBtn = page.getByTestId('save-images');
    await expect(saveBtn).toBeVisible();
    await saveBtn.click();
    await expect(page.getByTestId('markdown-link')).toBeVisible({ timeout: 5000 });

    // 4. Fill the Bug form
    const title = `E2E test bead ${Date.now()}`;
    createdTitles.push(title);
    await page.getByTestId('issue-title').fill(title);

    // Author a custom acceptance-criteria line via the structured builder
    // (lo-9skm): enable CUSTOM and type free-form text. It serializes into the
    // acceptance_criteria field as "- [ ] Bug no longer reproduces after fix".
    await page.getByTestId('ac-toggle-custom').click();
    await page.getByTestId('ac-input-custom').fill('Bug no longer reproduces after fix');

    // 5. Scroll to Create Bead and click
    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    const createBtn = page.getByTestId('create-bead');
    await expect(createBtn).toBeVisible();
    await createBtn.click();

    // 6. Verify success state
    const beadCreated = page.getByTestId('bead-created');
    await expect(beadCreated).toBeVisible({ timeout: 15000 });

    // Verify bead ID format
    const beadIdEl = page.getByTestId('created-bead-id');
    await expect(beadIdEl).toBeVisible();
    const beadId = (await beadIdEl.textContent()) || '';
    expect(beadId).toMatch(/^lo-\w+$/);
    createdBeadIds.push(beadId);

    // 7. Verify undo toast is visible
    const toast = page.getByTestId('undo-toast');
    await expect(toast).toBeVisible();
    await expect(toast).toContainText(beadId);

    // 8. Verify success action buttons
    await expect(page.getByTestId('copy-bead-id')).toBeVisible();
    // open-beads-ui link is conditionally rendered only when server provides url
    // Since lo-ymr removed the hardcoded url, this element should NOT be visible
    await expect(page.getByTestId('open-beads-ui')).not.toBeVisible();
    await expect(page.getByTestId('new-issue')).toBeVisible();

    // 9. Verify bead in bd CLI
    const beadData = await bdShowJson(beadId, WORKSPACE_ROOT);
    expect(beadData.title).toBe(title);

    // Verify description contains image markdown link
    const desc = String(beadData.description || '');
    expect(desc).toContain('![');
    expect(desc).toContain('docs/ticket_images/');

    // Verify acceptance_criteria landed in the structured field (post legacy-fxc1)
    expect(beadData.acceptance_criteria).toContain('Bug no longer reproduces after fix');

    // Verify has-screenshot is auto-set (deterministic from upload).
    // 'agent-ready' is no longer auto-injected — the verification-checkbox UI was deleted in d960.
    const labels = beadData.labels as string[];
    expect(labels).toContain('has-screenshot');
    expect(labels).not.toContain('agent-ready');

    // 10. Click "New Issue" and verify reset
    await page.getByTestId('new-issue').click();

    // Form should be visible again (not success state)
    await expect(page.getByTestId('issue-form')).toBeVisible();
    await expect(page.getByTestId('bead-created')).not.toBeVisible();

    // Canvas should be cleared (empty state)
    await expect(page.getByTestId('empty-state')).toBeVisible();
  });

  test('undo create: create bead then click undo', async ({ page }) => {
    // Quick create flow — just title, no images
    const title = `E2E undo test ${Date.now()}`;
    createdTitles.push(title);
    await page.getByTestId('issue-title').fill(title);

    // Scroll and create
    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.getByTestId('create-bead').click();

    // Wait for success state
    const beadCreated = page.getByTestId('bead-created');
    await expect(beadCreated).toBeVisible({ timeout: 15000 });

    const beadId = (await page.getByTestId('created-bead-id').textContent()) || '';
    expect(beadId).toMatch(/^lo-\w+$/);
    createdBeadIds.push(beadId);

    await expect(page.getByTestId('undo-toast')).toBeVisible({ timeout: 5000 });
    const undoBtn = page.getByTestId('undo-create');
    await undoBtn.scrollIntoViewIfNeeded();

    // Click undo and wait for the DELETE request to complete
    const [deleteResponse] = await Promise.all([
      page.waitForResponse(
        (resp) => resp.url().includes('/api/issues/') && resp.request().method() === 'DELETE',
      ),
      undoBtn.click(),
    ]);
    expect(deleteResponse.ok()).toBe(true);

    // Success state should be gone (undo clears it)
    await expect(page.getByTestId('bead-created')).not.toBeVisible();
    await expect(page.getByTestId('issue-form')).toBeVisible();

    // Verify bead was deleted — bd show should fail
    let beadExists = true;
    try {
      await bdShowJson(beadId, WORKSPACE_ROOT);
    } catch {
      beadExists = false;
    }
    expect(beadExists).toBe(false);
  });
});
