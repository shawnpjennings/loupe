import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { bdDeleteTestBead, cleanupScreenshots } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-8p66 — BEAD Detail showed screenshots as bare filename text and rendered
 * NOTHING when the referenced file was missing (404). Now each screenshot is a
 * thumbnail (served from /api/images/:filename) that loads into the canvas on
 * click, and a missing file shows a "not found" placeholder instead of silence.
 */

// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

const createdBeadIds: string[] = [];

async function createTestBead(title: string, description: string): Promise<string> {
  const resp = await fetch(`${BASE_URL}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, type: 'bug', priority: 4, description }),
  });
  const body = await resp.json();
  if (!body.id) throw new Error(`createTestBead failed: ${JSON.stringify(body)}`);
  createdBeadIds.push(body.id);
  return body.id;
}

test.describe('Screenshot thumbnails in BEAD Detail [lo-8p66]', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
    // Trailing dash is deliberate: matches auto-incremented uploads
    // Uploads preserve the fixture's name: the first lands as
    // test-screenshot.png, dedupes as test-screenshot-N.png. The bare name
    // is no longer a committed repo file (lo-rh9n removed it), so delete
    // both forms — sparing it leaked one file per suite run (lo-8vlv).
    cleanupScreenshots(WORKSPACE_ROOT, ['test-screenshot-', 'test-screenshot.png']);
  });

  test('uploaded screenshot renders as a real thumbnail and is selectable', async ({ page }) => {
    const beadId = await createTestBead(
      `lo-8p66 thumb ${Date.now()}`,
      'Test bead for lo-8p66 thumbnail spec',
    );

    await page.goto('/');
    const row = page.getByTestId(`issue-${beadId}`);
    await expect(row).toBeVisible({ timeout: 18000 });
    await row.click();
    await expect(page.getByTestId('bead-editor')).toBeVisible({ timeout: 5000 });

    await page.locator('[data-testid="bead-editor-file-input"]').setInputFiles(FIXTURE);

    // A real <img> thumbnail renders (not a filename string, not the placeholder).
    const thumb = page.getByTestId('screenshot-thumb-img').first();
    await expect(thumb).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('screenshot-thumb-missing')).toHaveCount(0);

    // The image actually decoded (file is served, not broken).
    await expect
      .poll(async () =>
        thumb.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0),
      )
      .toBe(true);

    // Clicking the thumbnail tile marks it active (the click-to-canvas wiring).
    const tile = page.getByTestId('bead-editor-screenshot-0');
    await tile.click();
    await expect(tile).toHaveClass(/border-loupe-accent/);
  });

  test('missing screenshot file shows a "not found" placeholder, not a blank', async ({ page }) => {
    // Reference a file that does not exist on disk.
    const beadId = await createTestBead(
      `lo-8p66 missing ${Date.now()}`,
      'Missing-image bead.\n\n![gone.png](docs/ticket_images/lo-8p66-nonexistent.png)',
    );

    await page.goto('/');
    const row = page.getByTestId(`issue-${beadId}`);
    await expect(row).toBeVisible({ timeout: 18000 });
    await row.click();
    await expect(page.getByTestId('bead-editor')).toBeVisible({ timeout: 5000 });

    // 5s was too tight to be measuring the placeholder at all (lo-qwqq). Two
    // serialized waits stack here: the editor's getBead lands ~7s after the
    // click on a ~299-bead workspace (measured 2026-08-06: /api/issues/:id
    // 1.3–4.8s, fetched more than once), and only THEN does the <img> mount,
    // 404, and flip to the placeholder. The app is correct, just slow — the
    // latency itself is tracked in lo-6fx0.
    const placeholder = page.getByTestId('screenshot-thumb-missing');
    await expect(placeholder.first()).toBeVisible({ timeout: 25000 });
    await expect(placeholder.first()).toContainText(/not found/i);
  });
});
