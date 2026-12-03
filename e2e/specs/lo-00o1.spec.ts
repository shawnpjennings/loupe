import { test, expect } from '../fixtures';
import { useBeadCleanup, createTrackedBead } from '../helpers/bead-cleanup';
import { openBeadEditor } from '../helpers/open-bead-editor';
import { waitForBeadPut } from '../helpers/wait-for-bead-put';
import { waitForBeadRow } from '../helpers/wait-for-bead';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-00o1 — save specs raced a fixed 5s toast budget against a bd/Dolt write
 * that can take 1–12s under load. They now wait on the PUT response, then give
 * the toast a short budget. This spec pins the contract that makes that sound:
 * the "Saved" toast follows the PUT, and only the PUT — a deliberately slow
 * save (held 4s) still shows its toast promptly once the write answers.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const API = `http://127.0.0.1:${Number(process.env.PORT || 3002)}`;
const HOLD_MS = 4000;

test.describe('lo-00o1 — Saved toast follows the PUT, whatever its latency', () => {
  const beads = useBeadCleanup(WORKSPACE_ROOT);

  test('a slow save shows no toast early and the toast right after the PUT', async ({
    page,
    request,
  }) => {
    const id = await createTrackedBead(
      request,
      API,
      { title: `lo-00o1 slow-save probe ${Date.now()}`, type: 'task', priority: 3 },
      beads,
    );

    await page.route(`**/api/issues/${id}`, async (route) => {
      if (route.request().method() !== 'PUT') return route.continue();
      await new Promise((r) => setTimeout(r, HOLD_MS));
      await route.continue();
    });

    await page.goto('/');
    await waitForBeadRow(page, id);
    await openBeadEditor(page, id);
    await page.getByTestId('bead-editor-title').fill(`lo-00o1 saved ${Date.now()}`);

    const put = waitForBeadPut(page, id);
    await page.getByTestId('bead-editor-save').click();

    // While the PUT is held, there must be no "Saved" toast yet.
    await page.waitForTimeout(HOLD_MS / 2);
    await expect(page.getByText(`Saved ${id}`)).toHaveCount(0);

    expect((await put).ok()).toBeTruthy();
    await expect(page.getByText(`Saved ${id}`)).toBeVisible({ timeout: 5000 });
  });
});
