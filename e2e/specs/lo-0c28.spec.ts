import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { bdDeleteTestBead, cleanupScreenshots } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-0c28: BeadEditor canvas no longer reverts to images[0] after a new upload.
 *
 * Before this fix, the useEffect that fetched images[0] re-fired whenever the
 * images array changed — overwriting the just-uploaded canvas image with the
 * FIRST one in the list. The user's just-pasted screenshot vanished from the
 * canvas with no way to view it.
 *
 * Fix: an `activeImageIndex` state tracks which screenshot the canvas should
 * render. addScreenshot sets it to the new image's index. The useEffect now
 * fetches images[activeImageIndex], not always images[0].
 *
 * Verification: after uploading a second screenshot, the second chip should
 * be visually marked active (border/bg differ from inactive chips).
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
      description: 'Test bead for lo-0c28 active-image spec',
    }),
  });
  const body = await resp.json();
  if (!body.id) throw new Error(`createTestBead failed: ${JSON.stringify(body)}`);
  createdBeadIds.push(body.id);
  return body.id;
}

test.describe('lo-0c28: canvas tracks the most-recently-uploaded screenshot', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
    cleanupScreenshots(WORKSPACE_ROOT, ['test-screenshot-', 'test-screenshot.png']);
  });

  test('after uploading a second screenshot, the second chip is marked active', async ({
    page,
  }) => {
    const beadId = await createTestBead(`lo-0c28 active ${Date.now()}`);

    await page.goto('/');
    const row = page.getByTestId(`issue-${beadId}`);
    await expect(row).toBeVisible({ timeout: 18000 });
    await row.click();

    await expect(page.getByTestId('bead-editor')).toBeVisible({ timeout: 5000 });

    // Upload first screenshot.
    await page.locator('[data-testid="bead-editor-file-input"]').setInputFiles(FIXTURE);
    const chip0 = page.getByTestId('bead-editor-screenshot-0');
    await expect(chip0).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(600);

    // First chip is active.
    await expect(chip0).toHaveClass(/border-loupe-accent/);

    // Upload a second screenshot.
    await page.locator('[data-testid="bead-editor-file-input"]').setInputFiles(FIXTURE);
    const chip1 = page.getByTestId('bead-editor-screenshot-1');
    await expect(chip1).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(600);

    // After the second upload the SECOND chip is now active. The first is no
    // longer marked active (it lost the bg-loupe-accent styling).
    await expect(chip1).toHaveClass(/border-loupe-accent/);
    await expect(chip1).toHaveClass(/bg-loupe-accent\/10/);
    await expect(chip0).not.toHaveClass(/bg-loupe-accent\/10/);

    // Clicking the first chip should switch active back to it.
    await chip0.click();
    await expect(chip0).toHaveClass(/bg-loupe-accent\/10/);
  });
});
