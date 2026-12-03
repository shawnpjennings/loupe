import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { bdShowJson, bdDeleteTestBead, cleanupScreenshots } from '../helpers/bd-helpers';
import { waitForScreenshotPersisted } from '../helpers/wait-for-screenshot-persist';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-lelj: BeadEditor sidebar Screenshots gains a remove button per chip.
 *
 * Before this fix the sidebar rendered each filename as a bare <code> with
 * no remove affordance. Users could see the screenshot listed but could not
 * delete it from any UI surface — they had to hand-edit the description.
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
      description: 'Test bead for lo-lelj remove-screenshot spec',
    }),
  });
  const body = await resp.json();
  if (!body.id) throw new Error(`createTestBead failed: ${JSON.stringify(body)}`);
  createdBeadIds.push(body.id);
  return body.id;
}

test.describe('lo-lelj: remove screenshot button in BeadEditor sidebar', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
    cleanupScreenshots(WORKSPACE_ROOT, ['test-screenshot-', 'test-screenshot.png']);
  });

  test('clicking the remove button strips the image from sidebar AND from the bead description', async ({
    page,
  }) => {
    const beadId = await createTestBead(`lo-lelj remove ${Date.now()}`);

    await page.goto('/');
    const row = page.getByTestId(`issue-${beadId}`);
    await expect(row).toBeVisible({ timeout: 18000 });
    await row.click();

    await expect(page.getByTestId('bead-editor')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('bead-editor-title')).not.toHaveValue('', { timeout: 15_000 });

    await page.locator('[data-testid="bead-editor-file-input"]').setInputFiles(FIXTURE);
    await waitForScreenshotPersisted(page, beadId, WORKSPACE_ROOT);

    // Sanity: server description now has the image.
    const before = await bdShowJson(beadId, WORKSPACE_ROOT);
    expect(String(before.description ?? '')).toMatch(/!\[[^\]]*\]\([^)]+\)/);

    // The remove button must exist with a clear aria-label.
    const removeBtn = page.getByTestId('bead-editor-screenshot-remove-0');
    await expect(removeBtn).toBeVisible();
    await expect(removeBtn).toHaveAttribute('aria-label', /Remove /);

    await removeBtn.click();

    // Sidebar chip is gone.
    await expect(page.getByTestId('bead-editor-screenshot-0')).not.toBeVisible({ timeout: 5000 });

    // Server-side description no longer references the removed image. The
    // remove path also goes through persistImagesToDescription, which can
    // take >600ms for the bd CLI round-trip — poll instead of fixed sleep.
    await expect
      .poll(
        async () => {
          const bead = await bdShowJson(beadId, WORKSPACE_ROOT);
          return String(bead.description ?? '');
        },
        { timeout: 8000 },
      )
      .not.toMatch(/!\[[^\]]*\]\([^)]+\)/);
  });
});
