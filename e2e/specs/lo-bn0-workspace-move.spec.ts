import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import {
  ALT_WS_NAME,
  ALT_WS_PREFIX,
  altWsPath,
  setupAltWorkspace,
  teardownAltWorkspace,
} from '../helpers/alt-workspace';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

const execFileAsync = promisify(execFile);

/**
 * lo-bn0: Assign New Workspace option.
 *
 * After accidentally creating a bead in the wrong workspace, the user needs
 * a way to move it to the right one. This spec exercises the full UI flow
 * via the BeadEditor's "Move to workspace" control:
 *   1. Create a bead in loupe via API.
 *   2. Open it in the BeadEditor (click sidebar row).
 *   3. Pick the alt workspace from the move-to dropdown.
 *   4. Confirm the destructive action.
 *   5. Verify the source bead is closed with a redirect note.
 *   6. Verify the new bead exists in the alt workspace.
 *
 * Cleanup deletes both source + destination so the test doesn't leak beads
 * across two workspaces.
 *
 * The destination is a throwaway workspace the spec creates (lo-12tt); it used
 * to be a real sibling workspace, which only exists on some machines.
 * Loupe performs the move itself (copy into the target, close the source with
 * "Moved to <new id>"), since bd 1.0.3 has no `bd move` (lo-mu73).
 */

// The suite's own workspace, never the repo's .beads (lo-od5g).
const LOUPE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

// Track created beads in both rigs so we can clean up both sides.
const sourceBeadIds: string[] = [];

async function createSourceBead(title: string): Promise<string> {
  const resp = await fetch(`${BASE_URL}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      type: 'task',
      priority: 4,
      description: 'lo-bn0 spec — testing cross-workspace move',
    }),
  });
  const body = await resp.json();
  if (!body.id) throw new Error(`createSourceBead failed: ${JSON.stringify(body)}`);
  sourceBeadIds.push(body.id);
  return body.id;
}

async function bdShowReason(id: string, cwd: string): Promise<string> {
  // bd show output includes "Close reason: ..." when a bead is closed.
  const { stdout } = await execFileAsync('bd', ['show', id], { cwd, timeout: 10000 });
  return stdout;
}

test.describe('lo-bn0: move bead between workspaces', () => {
  test.describe.configure({ timeout: 90_000 });

  test.beforeAll(async () => {
    await setupAltWorkspace();
  });

  test.afterAll(async () => {
    // Source beads live in loupe; the original bead is closed (not deleted)
    // by the move, but bd delete still removes it cleanly.
    for (const id of sourceBeadIds) {
      await bdDeleteTestBead(id, LOUPE_ROOT);
    }
    // Destination beads live in the alt workspace, which teardown deletes
    // whole; it also restores loupe so later specs sharing one server aren't
    // poisoned by leaked workspace state.
    await teardownAltWorkspace();
  });

  test('BeadEditor exposes a Move to workspace control with non-active workspaces only', async ({
    page,
  }) => {
    const beadId = await createSourceBead(`lo-bn0 visibility ${Date.now()}`);
    await page.goto('/');
    const row = page.getByTestId(`issue-${beadId}`);
    await expect(row).toBeVisible({ timeout: 18000 });
    await row.click();

    const dropdown = page.getByTestId('bead-editor-move-target');
    await expect(dropdown).toBeVisible({ timeout: 5000 });

    // Active workspace (loupe) MUST NOT appear; the alt workspace MUST.
    const optionTexts = await dropdown.locator('option').allTextContents();
    expect(optionTexts).toContain('Choose workspace...');
    expect(optionTexts).not.toContain('loupe');
    expect(optionTexts).toContain(ALT_WS_NAME);

    // Move button is disabled until a target is chosen.
    const moveBtn = page.getByTestId('bead-editor-move-btn');
    await expect(moveBtn).toBeDisabled();
  });

  test('selecting a workspace and confirming moves the bead and closes the source', async ({
    page,
  }) => {
    // Loupe performs the move itself since bd 1.0.3 has no `bd move` (lo-mu73).
    test.setTimeout(45_000);

    const sourceId = await createSourceBead(`lo-bn0 move ${Date.now()}`);
    await page.goto('/');
    const row = page.getByTestId(`issue-${sourceId}`);
    await expect(row).toBeVisible({ timeout: 18000 });
    await row.click();

    // Pick the alt workspace — use selectOption so React state syncs.
    await page.getByTestId('bead-editor-move-target').selectOption(altWsPath());

    // Move button enables once a target is selected.
    const moveBtn = page.getByTestId('bead-editor-move-btn');
    await expect(moveBtn).toBeEnabled();
    await moveBtn.click();

    // Confirm step appears with the destructive-action warning.
    const confirmBtn = page.getByTestId('bead-editor-confirm-move');
    await expect(confirmBtn).toBeVisible();
    await expect(page.getByTestId('bead-editor-move-confirm')).toContainText("won't transfer");

    await confirmBtn.click();

    // The move runs several bd calls across two workspaces, which can take a few
    // seconds. Poll the source bead's close-reason instead of a fixed wait.
    let sourceShow = '';
    await expect(async () => {
      sourceShow = await bdShowReason(sourceId, LOUPE_ROOT);
      expect(sourceShow).toMatch(new RegExp(`Close reason: Moved to ${ALT_WS_PREFIX}-\\w+`));
    }).toPass({ timeout: 20_000 });

    const newIdMatch = sourceShow.match(new RegExp(`Moved to (${ALT_WS_PREFIX}-\\w+)`));
    expect(newIdMatch).not.toBeNull();
    const newId = newIdMatch![1];

    // Verify the destination bead exists in the alt workspace with the redirect note.
    const destShow = await bdShowReason(newId, altWsPath());
    expect(destShow).toContain(`(Moved from ${sourceId})`);
  });

  test('cancel button on the confirm step backs out of the move', async ({ page }) => {
    const beadId = await createSourceBead(`lo-bn0 cancel ${Date.now()}`);
    await page.goto('/');
    const row = page.getByTestId(`issue-${beadId}`);
    await expect(row).toBeVisible({ timeout: 18000 });
    await row.click();

    await page.getByTestId('bead-editor-move-target').selectOption(altWsPath());
    await page.getByTestId('bead-editor-move-btn').click();
    await page.getByTestId('bead-editor-cancel-move').click();

    // Back to the picker state — dropdown is visible again, Move button present.
    await expect(page.getByTestId('bead-editor-move-target')).toBeVisible();
    await expect(page.getByTestId('bead-editor-move-btn')).toBeVisible();

    // The bead is still in loupe (not moved).
    const show = await bdShowReason(beadId, LOUPE_ROOT);
    expect(show).not.toContain('Moved to');
  });
});
