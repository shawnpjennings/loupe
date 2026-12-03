import { test, expect } from '../fixtures';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

const createdBeadIds: string[] = [];

async function createTestBead(title: string, type = 'task'): Promise<string> {
  const resp = await fetch(`${BASE_URL}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, type, priority: 2 }),
  });
  const body = await resp.json();
  createdBeadIds.push(body.id);
  return body.id;
}

test.describe('Kanban Board', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  test('board renders with 4 columns', async ({ page }) => {
    await page.goto('/kanban');
    await page.waitForLoadState('domcontentloaded');

    const board = page.getByTestId('kanban-board');
    await expect(board).toBeVisible({ timeout: 10000 });

    // Verify 4 column headers
    await expect(page.getByTestId('kanban-column-open')).toBeVisible();
    await expect(page.getByTestId('kanban-column-in_progress')).toBeVisible();
    await expect(page.getByTestId('kanban-column-blocked')).toBeVisible();
    await expect(page.getByTestId('kanban-column-closed')).toBeVisible();
  });

  test('cards show placeholder when no thumbnail', async ({ page }) => {
    const beadId = await createTestBead('Kanban Placeholder Test');

    await page.goto('/kanban');
    await page.waitForLoadState('domcontentloaded');

    // Wait for the card to appear
    const card = page.getByTestId(`kanban-card-${beadId}`);
    await expect(card).toBeVisible({ timeout: 20000 });

    // Enable optional screenshot heroes (off by default for compact cards)
    await page.getByTestId('kanban-toggle-thumbnails').click();

    // Should show placeholder (no screenshot attached)
    const placeholder = card.getByTestId('card-placeholder');
    await expect(placeholder).toBeVisible();
  });

  test('edit from card opens the bead inspector', async ({ page }) => {
    const beadId = await createTestBead('Kanban Edit Test');

    await page.goto('/kanban');
    await page.waitForLoadState('domcontentloaded');

    const card = page.getByTestId(`kanban-card-${beadId}`);
    await expect(card).toBeVisible({ timeout: 20000 });

    // Click edit button on the card
    await card.hover();
    const editBtn = page.getByTestId(`kanban-edit-${beadId}`);
    await expect(editBtn).toBeVisible();
    await editBtn.click();

    // In the 4-panel shell, kanban edit routes to the inspector in the Bead
    // Detail panel (the EditBead modal is no longer mounted from App).
    await expect(page.getByTestId('bead-editor-title')).toBeVisible({ timeout: 15000 });

    // Closing the inspector returns to the board.
    await page.getByTestId('bead-editor-back').click();
    await expect(page.getByTestId('bead-editor-title')).not.toBeVisible();
  });

  test('image serving security: path traversal returns 403', async ({ request }) => {
    const resp = await request.get(`${BASE_URL}/api/images/..%2F..%2F..%2Fetc%2Fpasswd`);
    expect(resp.status()).toBe(403);
  });

  test('navigation toggle between capture and kanban', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // Click Kanban nav button
    await page.getByTestId('nav-kanban').click();
    await expect(page).toHaveURL(/\/kanban/);
    await expect(page.getByTestId('kanban-board')).toBeVisible({ timeout: 5000 });

    // Click Capture nav button
    await page.getByTestId('nav-capture').click();
    await expect(page).toHaveURL(/\/$/);
    // Canvas or empty state should be visible
    const captureCanvas = page.getByTestId('capture-canvas');
    const emptyState = page.getByTestId('empty-state');
    await expect(captureCanvas.or(emptyState)).toBeVisible({ timeout: 5000 });
  });
});
