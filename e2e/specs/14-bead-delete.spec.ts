import { test, expect } from '../fixtures';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { openBeadEditor } from '../helpers/open-bead-editor';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

const execFileAsync = promisify(execFile);
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

/** Create a test bead via the server API */
async function createTestBead(title: string): Promise<string> {
  const resp = await fetch(`${BASE_URL}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, type: 'task', priority: 3 }),
  });
  const body = await resp.json();
  return body.id;
}

/** Navigate and wait for a specific bead to appear in the sidebar */
async function waitForBead(page: import('@playwright/test').Page, beadId: string) {
  await page.goto('/');
  await page.getByTestId('recent-issues').waitFor({ state: 'visible', timeout: 10000 });
  const row = page.getByTestId(`issue-${beadId}`);
  try {
    await expect(row).toBeVisible({ timeout: 18000 });
  } catch {
    await page.reload();
    await page.getByTestId('recent-issues').waitFor({ state: 'visible', timeout: 10000 });
    await expect(row).toBeVisible({ timeout: 18000 });
  }
}

test.describe('Bead Delete', () => {
  const createdBeadIds: string[] = [];

  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  test('delete flow with confirmation', async ({ page }) => {
    const beadId = await createTestBead('Bead to delete in Playwright');
    createdBeadIds.push(beadId);
    await waitForBead(page, beadId);
    await openBeadEditor(page, beadId);

    const editor = page.getByTestId('bead-editor');
    await editor.getByTestId('bead-editor-delete').click();
    await expect(editor.getByText('Delete this bead?')).toBeVisible();

    await editor.getByTestId('bead-editor-delete-confirm-btn').click();

    // The editor closes optimistically on Confirm (lo-6fx0) — it used to wait
    // for the bd/Dolt delete commit, which needed a 15s budget (lo-kzfn).
    await expect(page.getByTestId('bead-editor')).not.toBeVisible({ timeout: 2000 });

    // The DELETE lands in the background; poll until bd no longer finds it.
    await expect
      .poll(
        async () => {
          try {
            await execFileAsync('bd', ['show', beadId, '--json'], {
              cwd: WORKSPACE_ROOT,
              timeout: 10000,
            });
            return 'still there';
          } catch {
            return 'deleted';
          }
        },
        { timeout: 30000 },
      )
      .toBe('deleted');
  });

  test('cancel delete returns to edit state', async ({ page }) => {
    const beadId = await createTestBead('Bead cancel delete test');
    createdBeadIds.push(beadId);
    await waitForBead(page, beadId);
    await openBeadEditor(page, beadId);

    const editor = page.getByTestId('bead-editor');
    await editor.getByTestId('bead-editor-delete').click();
    await expect(editor.getByText('Delete this bead?')).toBeVisible();

    await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(editor.getByText('Delete this bead?')).not.toBeVisible();
    await expect(page.getByTestId('bead-editor-save')).toBeVisible();

    await page.getByTestId('bead-editor-back').click();
    await bdDeleteTestBead(beadId, WORKSPACE_ROOT);
  });
});
