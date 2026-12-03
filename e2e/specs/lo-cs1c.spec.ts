import { test, expect } from '../fixtures';
import { useBeadCleanup, createTrackedBead } from '../helpers/bead-cleanup';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-cs1c — closing a bead from the Detail panel saved correctly, but the
 * Status select flipped back to OPEN. The panel passed a fresh `preview`
 * object every render, so BeadEditor re-seeded its form from the stale
 * sidebar row whenever the shell re-rendered (e.g. onUpdated after Save).
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

test.describe('Detail panel keeps saved values after Update [lo-cs1c]', () => {
  const beads = useBeadCleanup(WORKSPACE_ROOT);

  test('closing a bead opened from the sidebar keeps Status = Closed after save', async ({
    page,
    request,
  }) => {
    const id = await createTrackedBead(
      request,
      BASE_URL,
      { title: 'lo-cs1c close-me bead', type: 'bug', priority: 3 },
      beads,
    );

    await page.goto('/');
    // Open via the sidebar row — that path supplies the preview prop.
    const row = page.getByTestId(`issue-${id}`);
    await expect(row).toBeVisible({ timeout: 20000 });
    await row.click();

    const status = page.getByTestId('bead-editor-status');
    const title = page.getByTestId('bead-editor-title');
    await expect(status).toHaveValue('open', { timeout: 15000 });
    await expect(title).toHaveValue('lo-cs1c close-me bead');

    await title.fill('lo-cs1c renamed bead');
    await status.selectOption('closed');
    await page.getByTestId('bead-editor-save').click();
    await expect(page.getByText(`Saved ${id}`)).toBeVisible({ timeout: 15000 });

    // Server has it closed…
    await expect
      .poll(async () => (await (await request.get(`${BASE_URL}/api/issues/${id}`)).json()).status, {
        timeout: 10000,
      })
      .toBe('closed');

    // …and the form still says so after the post-save re-renders settle.
    await page.waitForTimeout(1500);
    await expect(status).toHaveValue('closed');
    await expect(title).toHaveValue('lo-cs1c renamed bead');
  });
});
