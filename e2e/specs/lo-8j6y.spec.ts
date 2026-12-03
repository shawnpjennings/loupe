import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { copyFileSync, unlinkSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { bdDeleteTestBead, cleanupScreenshots } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-8j6y: BeadEditor preserves the original filename on file-picker upload.
 *
 * Before this fix, every uploaded screenshot was renamed to
 * `bug-<timestamp>.png`, throwing away the user's original filename. The chip
 * in the sidebar then showed an unrecognizable name, making it impossible to
 * tell which file was which.
 */

// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SOURCE_FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

const createdBeadIds: string[] = [];
const tempFiles: string[] = [];

async function createTestBead(title: string): Promise<string> {
  const resp = await fetch(`${BASE_URL}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      type: 'bug',
      priority: 4,
      description: 'Test bead for lo-8j6y filename-preservation spec',
    }),
  });
  const body = await resp.json();
  if (!body.id) throw new Error(`createTestBead failed: ${JSON.stringify(body)}`);
  createdBeadIds.push(body.id);
  return body.id;
}

test.describe('lo-8j6y: preserve original filename on upload', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
    for (const f of tempFiles) {
      if (existsSync(f)) {
        try {
          unlinkSync(f);
        } catch {
          /* best effort */
        }
      }
    }
    cleanupScreenshots(WORKSPACE_ROOT, ['lo-8j6y-sample-']);
  });

  test('uploading a file named lo-8j6y-sample.png shows that name (sanitized) in the sidebar chip', async ({
    page,
  }) => {
    const beadId = await createTestBead(`lo-8j6y filename ${Date.now()}`);

    // Copy the fixture to a temp file with a recognizable name so the upload
    // exercises the file-picker path with a known source filename.
    const namedFixture = join(tmpdir(), `lo-8j6y-sample-${Date.now()}.png`);
    copyFileSync(SOURCE_FIXTURE, namedFixture);
    tempFiles.push(namedFixture);

    await page.goto('/');
    const row = page.getByTestId(`issue-${beadId}`);
    await expect(row).toBeVisible({ timeout: 18000 });
    await row.click();

    await expect(page.getByTestId('bead-editor')).toBeVisible({ timeout: 5000 });

    await page.locator('[data-testid="bead-editor-file-input"]').setInputFiles(namedFixture);

    const chip = page.getByTestId('bead-editor-screenshot-0');
    await expect(chip).toBeVisible({ timeout: 5000 });

    // The chip text should contain the sanitized form of the original name —
    // not the legacy `bug-<timestamp>.png` shape.
    const chipText = await chip.textContent();
    expect(chipText).toContain('lo-8j6y-sample');
    expect(chipText).not.toMatch(/^bug-\d{4}-\d{2}-\d{2}/);
  });
});
