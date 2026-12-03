import { test, expect } from '../fixtures';
import { useBeadCleanup, createTrackedBead } from '../helpers/bead-cleanup';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-pxcv — Priority and Status used to live near the bottom of the Detail
 * panel; they now sit directly under the Title field, above the TYPE buttons.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

test.describe('Detail panel: priority & status directly under the title [lo-pxcv]', () => {
  const beads = useBeadCleanup(WORKSPACE_ROOT);

  test('priority and status render between the title field and the type buttons', async ({
    page,
    request,
  }) => {
    const id = await createTrackedBead(
      request,
      BASE_URL,
      { title: 'lo-pxcv placement bead', type: 'bug', priority: 2 },
      beads,
    );

    await page.goto('/');
    await expect(page.getByTestId('bead-sort')).toBeVisible({ timeout: 20000 });
    await page.evaluate(
      (beadId) =>
        window.dispatchEvent(new CustomEvent('loupe:select-bead', { detail: { id: beadId } })),
      id,
    );
    await expect(page.getByTestId('bead-editor-title')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('bead-editor-title')).not.toHaveValue('', { timeout: 15000 });

    const editor = page.getByTestId('bead-editor');
    const titleBox = await page.getByTestId('bead-editor-title').boundingBox();
    const priorityBox = await editor.getByTestId('priority-selector').boundingBox();
    const statusBox = await page.getByTestId('bead-editor-status').boundingBox();
    const typeBox = await page.getByTestId('bead-editor-type-bug').boundingBox();

    expect(titleBox && priorityBox && statusBox && typeBox).toBeTruthy();
    // Priority sits below the title…
    expect(priorityBox!.y).toBeGreaterThan(titleBox!.y);
    // …and above the TYPE icon buttons.
    expect(priorityBox!.y).toBeLessThan(typeBox!.y);
    // Status is on the same row as priority (side-by-side pair).
    expect(Math.abs(statusBox!.y - priorityBox!.y)).toBeLessThan(30);
    expect(statusBox!.x).toBeGreaterThan(priorityBox!.x);
  });
});
