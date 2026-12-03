import { test, expect } from '../fixtures';
import { bdShowJson, bdDeleteTestBead } from '../helpers/bd-helpers';
import { openBeadEditor } from '../helpers/open-bead-editor';
import { waitForBeadPut } from '../helpers/wait-for-bead-put';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

const createdBeadIds: string[] = [];

/** Create a test bead via the server API */
async function createTestBead(title: string): Promise<string> {
  const resp = await fetch(`${BASE_URL}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      type: 'bug',
      priority: 2,
      description: 'Test bead for edit spec',
    }),
  });
  const body = await resp.json();
  createdBeadIds.push(body.id);
  return body.id;
}

test.describe('Bead Edit', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  /** Helper: navigate and wait for a specific bead to appear in the sidebar */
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

  test('open bead editor and verify fields populated', async ({ page }) => {
    const beadId = await createTestBead('Playwright Edit Test Bead');
    await waitForBead(page, beadId);
    await openBeadEditor(page, beadId);

    await expect(page.getByTestId('bead-editor-title')).toHaveValue('Playwright Edit Test Bead');
    await expect(page.getByTestId('bead-editor-status')).toBeVisible();

    await page.getByTestId('bead-editor-back').click();
    await expect(page.getByTestId('bead-editor-title')).not.toBeVisible();
  });

  test('edit title and save', async ({ page }) => {
    const beadId = await createTestBead('Edit Title Test Bead');
    await waitForBead(page, beadId);
    await openBeadEditor(page, beadId);

    await page.getByTestId('bead-editor-title').fill('Updated Title from Playwright');
    // Wait on the PUT itself, not a fixed clock: the bd/Dolt write takes 1–12s
    // depending on load, and the toast follows it immediately (lo-00o1, lo-6fx0).
    const put = waitForBeadPut(page, beadId);
    await page.getByTestId('bead-editor-save').click();
    expect((await put).ok()).toBeTruthy();
    await expect(page.getByText(`Saved ${beadId}`)).toBeVisible({ timeout: 5000 });

    const bead = await bdShowJson(beadId, WORKSPACE_ROOT);
    expect(bead.title).toBe('Updated Title from Playwright');
  });

  test('cancel edit preserves original', async ({ page }) => {
    const beadId = await createTestBead('Cancel Edit Test Bead');
    await waitForBead(page, beadId);
    await openBeadEditor(page, beadId);

    await page.getByTestId('bead-editor-title').fill('Should Not Be Saved');
    await page.getByTestId('bead-editor-back').click();
    await expect(page.getByTestId('bead-editor-title')).not.toBeVisible();

    const bead = await bdShowJson(beadId, WORKSPACE_ROOT);
    expect(bead.title).toBe('Cancel Edit Test Bead');
  });

  test('change status via dropdown', async ({ page }) => {
    const beadId = await createTestBead('Status Change Test Bead');
    await waitForBead(page, beadId);
    await openBeadEditor(page, beadId);

    await page.getByTestId('bead-editor-status').selectOption('in_progress');
    // See the title save test: wait on the PUT, then the toast (lo-00o1).
    const put = waitForBeadPut(page, beadId);
    await page.getByTestId('bead-editor-save').click();
    expect((await put).ok()).toBeTruthy();
    await expect(page.getByText(`Saved ${beadId}`)).toBeVisible({ timeout: 5000 });

    const bead = await bdShowJson(beadId, WORKSPACE_ROOT);
    expect(bead.status).toBe('in_progress');
  });
});
