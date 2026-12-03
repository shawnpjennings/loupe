import { test, expect } from '../fixtures';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-224i — Bulk select actions in the TABLE view: Change Priority and Close with
 * Note. Both apply to every selected bead via PUT /api/issues/:id (priority /
 * status+notes). A shared closing note ("Closed after review") records who closed them.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;
const PREFIX = 'lo-224i-bulktest';
const createdBeadIds: string[] = [];

async function createBead(title: string): Promise<string> {
  const resp = await fetch(`${BASE_URL}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, type: 'task', priority: 3 }),
  });
  const id = (await resp.json()).id as string;
  if (!id) throw new Error('createBead failed');
  createdBeadIds.push(id);
  return id;
}

async function getBead(id: string): Promise<{ priority: number; status: string; notes?: string }> {
  return (await fetch(`${BASE_URL}/api/issues/${id}`)).json();
}

/** Narrow the table to just the test beads and select them all. */
async function selectTestBeads(
  page: import('@playwright/test').Page,
  count: number,
): Promise<void> {
  // ListView (/list) has its own search box (`list-search-input`); the shared
  // IssueFilterBar `filter-search` is not rendered on this route. (lo-kzfn)
  await page.getByTestId('list-search-input').fill(PREFIX);
  const rows = page.locator('[data-testid^="list-row-"]');
  await expect.poll(() => rows.count(), { timeout: 15000 }).toBe(count);
  await page.getByTestId('select-all').click();
  await expect(page.getByTestId('bulk-action-bar')).toContainText(`${count} selected`);
}

let beadA: string;
let beadB: string;

test.describe('Bulk actions: change priority + close with note [lo-224i]', () => {
  test.beforeAll(async () => {
    beadA = await createBead(`${PREFIX} A`);
    beadB = await createBead(`${PREFIX} B`);
  });

  test.afterAll(async () => {
    for (const id of createdBeadIds) await bdDeleteTestBead(id, WORKSPACE_ROOT);
  });

  test('bulk change priority sets every selected bead', async ({ page }) => {
    await page.goto('/list');
    await expect(page.getByTestId('list-table')).toBeVisible({ timeout: 15000 });

    await selectTestBeads(page, 2);
    await page.getByTestId('bulk-change-priority').click();
    await page.getByTestId('bulk-priority-p0').click();

    await expect.poll(() => getBead(beadA).then((b) => b.priority), { timeout: 15000 }).toBe(0);
    await expect.poll(() => getBead(beadB).then((b) => b.priority), { timeout: 15000 }).toBe(0);
  });

  test('bulk close with note closes every selected bead and stamps the note', async ({ page }) => {
    await page.goto('/list');
    await expect(page.getByTestId('list-table')).toBeVisible({ timeout: 15000 });

    await selectTestBeads(page, 2);
    await page.getByTestId('bulk-close').click();
    await page.getByTestId('bulk-note-input').fill('Closed by test');
    await page.getByTestId('bulk-close-confirm').click();

    for (const id of [beadA, beadB]) {
      await expect.poll(() => getBead(id).then((b) => b.status), { timeout: 15000 }).toBe('closed');
      const bead = await getBead(id);
      expect(bead.notes ?? '').toContain('Closed by test');
    }
  });
});
