import { test, expect } from '../fixtures';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-qwqq — e2e/specs/lo-8p66.spec.ts:76 failed deterministically: the
 * "not found" placeholder for a missing screenshot was never seen.
 *
 * The app was never broken. The placeholder depends on two serialized
 * round-trips after the row click — the editor's getBead (measured 1.3–4.8s on
 * a ~299-bead workspace), and only THEN the <img> mounting, 404ing, and
 * flipping to the placeholder. The spec allowed 5s total, so it was timing out
 * before the thing it measures could exist.
 *
 * This guards the contract the placeholder actually rests on, which is what
 * makes the failure diagnosable next time: the images endpoint must 404 for a
 * missing file (not serve an SPA fallback or a 200 placeholder body), and the
 * UI must show ⚠ rather than a blank.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;
const MISSING = 'lo-qwqq-nonexistent.png';

const createdBeadIds: string[] = [];

test.describe('Missing-screenshot placeholder rests on a real 404 [lo-qwqq]', () => {
  test.describe.configure({ timeout: 120_000 });

  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  test('the images endpoint 404s for a missing file (the placeholder trigger)', async ({
    request,
  }) => {
    const resp = await request.get(`${BASE_URL}/api/images/${MISSING}`);
    // A 200 here — an SPA index.html fallback, say — would leave <img> with no
    // error to fire, and the placeholder would silently never appear.
    expect(resp.status()).toBe(404);
  });

  test('a bead referencing a missing file shows the placeholder, not a blank', async ({ page }) => {
    const resp = await fetch(`${BASE_URL}/api/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: `lo-qwqq missing image ${Date.now()}`,
        type: 'bug',
        priority: 4,
        description: `Missing-image bead.\n\n![gone.png](docs/ticket_images/${MISSING})`,
      }),
    });
    const body = await resp.json();
    const beadId = body.id as string;
    expect(beadId).toMatch(/^lo-\w+$/);
    createdBeadIds.push(beadId);

    await page.goto('/');
    const row = page.getByTestId(`issue-${beadId}`);
    await expect(row).toBeVisible({ timeout: 30000 });
    await row.click();
    await expect(page.getByTestId('bead-editor')).toBeVisible({ timeout: 15000 });

    // Budget covers getBead + the img's 404 round-trip. See the header note.
    await expect(page.getByTestId('screenshot-thumb-missing').first()).toBeVisible({
      timeout: 25000,
    });
    await expect(page.getByTestId('screenshot-thumb-missing').first()).toContainText(/not found/i);

    // And the real <img> must NOT be sitting there broken alongside it.
    await expect(page.getByTestId('screenshot-thumb-img')).toHaveCount(0);
  });
});
