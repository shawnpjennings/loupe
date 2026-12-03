import { test, expect } from '../fixtures';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-xh97 — Epic "BRAT" workflow. From a saved epic's BEAD Detail:
 *  - SELECT BRATS: attach existing open beads as children (PUT /api/issues/:id {parent}).
 *  - CREATE BRAT: open a new-bead form pre-linked to the epic (POST /api/issues {parent}).
 * Buttons are epic-only. Relationship surfaces in the epic's Children section and
 * the child's parent edge.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;
const createdBeadIds: string[] = [];

async function createBead(title: string, type: string): Promise<string> {
  const resp = await fetch(`${BASE_URL}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, type, priority: 2, description: 'lo-xh97 test' }),
  });
  const body = await resp.json();
  if (!body.id) throw new Error(`createBead failed: ${JSON.stringify(body)}`);
  createdBeadIds.push(body.id);
  return body.id;
}

async function parentOf(id: string): Promise<string | undefined> {
  const body = await (await fetch(`${BASE_URL}/api/issues/${id}`)).json();
  return body.parent?.id;
}

/**
 * Select a bead in the detail panel via the app's own event (no list UI
 * dependency). Waits for the app shell to mount first — goto() resolves before
 * React attaches the window listener, so an early dispatch would be lost.
 */
async function selectBead(page: import('@playwright/test').Page, id: string): Promise<void> {
  // The detail panel wrapper proves the shell (and its window event listeners)
  // mounted — present whether it shows the new-bead form or an editor.
  await page.getByTestId('right-sidebar').first().waitFor({ state: 'visible', timeout: 15000 });
  await page.evaluate((beadId) => {
    window.dispatchEvent(new CustomEvent('loupe:select-bead', { detail: { id: beadId } }));
  }, id);
  await expect(page.getByTestId('bead-editor-id')).toHaveText(id, { timeout: 15000 });
}

let epicId: string;
let taskId: string;
let bugId: string;

test.describe('Epic BRAT workflow [lo-xh97]', () => {
  test.beforeAll(async () => {
    epicId = await createBead('lo-xh97 test epic', 'epic');
    taskId = await createBead('lo-xh97 attachable task', 'task');
    bugId = await createBead('lo-xh97 plain bug', 'bug');
  });

  test.afterAll(async () => {
    for (const id of createdBeadIds) await bdDeleteTestBead(id, WORKSPACE_ROOT);
  });

  test('BRAT buttons appear only on a saved epic', async ({ page }) => {
    await page.goto('/');

    await selectBead(page, epicId);
    await expect(page.getByTestId('select-brats')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('create-brat')).toBeVisible();

    // Not on a non-epic bead.
    await selectBead(page, bugId);
    await expect(page.getByTestId('bead-editor-id')).toHaveText(bugId, { timeout: 15000 });
    await expect(page.getByTestId('brat-actions')).toHaveCount(0);
  });

  test('SELECT BRATS attaches an existing bead as a child', async ({ page }) => {
    await page.goto('/');
    await selectBead(page, epicId);
    await page.getByTestId('select-brats').click();

    await expect(page.getByTestId('brat-picker')).toBeVisible();
    await page.getByTestId('brat-picker-search').fill(taskId);

    // /api/issues/all can take a few seconds on a large workspace; the picker
    // shows "Loading beads…" until it resolves.
    const checkbox = page.getByTestId(`brat-checkbox-${taskId}`);
    await expect(checkbox).toBeVisible({ timeout: 15000 });
    await checkbox.check();
    await expect(page.getByTestId('brat-picker-confirm')).toHaveText(/Add 1 Child/);
    await page.getByTestId('brat-picker-confirm').click();

    // Modal closes and the task now nests under the epic's Children.
    await expect(page.getByTestId('brat-picker')).toHaveCount(0, { timeout: 15000 });
    await expect(page.getByTestId(`bead-editor-child-${taskId}`)).toBeVisible({ timeout: 15000 });

    // And the parent edge is real.
    await expect.poll(() => parentOf(taskId), { timeout: 15000 }).toBe(epicId);
  });

  test('CREATE BRAT opens a pre-linked form and creates a child', async ({ page }) => {
    await page.goto('/');
    await selectBead(page, epicId);
    await page.getByTestId('create-brat').click();

    // New-bead form, pre-linked to the epic.
    await expect(page.getByTestId('brat-parent-hint')).toContainText(epicId, { timeout: 15000 });

    await page.getByTestId('issue-title').fill('lo-xh97 created brat');
    await page.getByTestId('create-bead').click();

    // Success screen offers the BRAT affordances; capture the new id for cleanup.
    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('create-another-brat')).toBeVisible();
    await expect(page.getByTestId('back-to-epic')).toBeVisible();
    const newId = (await page.getByTestId('created-bead-id').textContent())?.trim();
    expect(newId).toBeTruthy();
    if (newId) createdBeadIds.push(newId);

    // The created bead is parented to the epic.
    await expect.poll(() => parentOf(newId!), { timeout: 15000 }).toBe(epicId);
  });
});
