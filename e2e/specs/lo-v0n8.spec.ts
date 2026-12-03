import { test, expect } from '../fixtures';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-v0n8 — epic & child visibility (Brat Pack feature)
 *
 * Covers:
 * - Sidebar By Status mode shows ← parent hint on dotted children
 * - Sidebar By Epic mode groups children, sorts numerically, hides closed
 * - Sidebar By Epic shows loose bead below divider
 * - BeadEditor shows parent pill on a child; clicking it navigates to the epic
 * - ListView mirrors the toggle and groups by epic
 * - Epic is a creatable issue type in BeadEditor's type dropdown
 * - View mode toggle persists across page reload (localStorage)
 */

// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

const execFileAsync = promisify(execFile);

// ─── bd helpers ───────────────────────────────────────────────────────────────

async function bdCreateEpic(title: string): Promise<string> {
  const { stdout } = await execFileAsync(
    'bd',
    [
      'create',
      '--title',
      title,
      '--type',
      'epic',
      '--priority',
      '2',
      '--description',
      'brat-pack-test',
    ],
    { cwd: WORKSPACE_ROOT, timeout: 10000 },
  );
  const m = stdout.match(/(lo-[a-z0-9]+)/);
  if (!m) throw new Error(`Could not parse epic id from: ${stdout}`);
  return m[1];
}

async function bdCreateChild(parentId: string, title: string): Promise<string> {
  const { stdout } = await execFileAsync(
    'bd',
    [
      'create',
      '--title',
      title,
      '--parent',
      parentId,
      '--priority',
      '2',
      '--description',
      'brat-pack-test',
    ],
    { cwd: WORKSPACE_ROOT, timeout: 10000 },
  );
  // Child IDs look like lo-abc.7
  const escaped = parentId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(${escaped}\\.\\d+)`);
  const m = stdout.match(re);
  if (!m) throw new Error(`Could not parse child id from: ${stdout}`);
  return m[1];
}

async function bdSetClosed(id: string): Promise<void> {
  // Use bd update --status closed (not bd close, so the spec doesn't depend on close-time hooks)
  await execFileAsync('bd', ['update', id, '--status', 'closed'], {
    cwd: WORKSPACE_ROOT,
    timeout: 10000,
  });
}

async function createLooseBead(title: string): Promise<string> {
  const resp = await fetch(`${BASE_URL}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, type: 'task', priority: 3, description: 'brat-pack-test' }),
  });
  const body = (await resp.json()) as { id?: string };
  if (!body.id) throw new Error(`createLooseBead failed: ${JSON.stringify(body)}`);
  return body.id;
}

// ─── Fixture state ─────────────────────────────────────────────────────────────

let epicId = '';
let childA = '';
let childB = '';
let childClosed = '';
let childTen = '';
let looseId = '';
const createdIds: string[] = [];

// ─── Suite ────────────────────────────────────────────────────────────────────

test.describe('lo-v0n8 — epic & child visibility', () => {
  test.beforeAll(async () => {
    const ts = Date.now();

    // Create the epic
    epicId = await bdCreateEpic(`brat-pack test epic ${ts}`);
    createdIds.push(epicId);

    // Create childA (.1), childB (.2)
    childA = await bdCreateChild(epicId, 'brat 1');
    createdIds.push(childA);

    childB = await bdCreateChild(epicId, 'brat 2');
    createdIds.push(childB);

    // Create a child we'll close
    childClosed = await bdCreateChild(epicId, 'brat closed');
    createdIds.push(childClosed);

    // Create 7 filler children (.4–.10) to push childTen to .10+ range
    for (let i = 1; i <= 7; i++) {
      const fillerId = await bdCreateChild(epicId, `brat filler ${i}`);
      createdIds.push(fillerId);
    }

    // Create childTen — will be .11 but numerically after the fillers
    childTen = await bdCreateChild(epicId, 'brat ten');
    createdIds.push(childTen);

    // Close one child via bd update (no close-time hooks)
    await bdSetClosed(childClosed);

    // Create a loose bead (no parent)
    looseId = await createLooseBead(`loose brat-pack test ${ts}`);
    createdIds.push(looseId);
  });

  test.afterAll(async () => {
    // Clean up children before the epic (to avoid dependency errors)
    const childIds = createdIds.filter((id) => id !== epicId && id !== looseId);
    for (const id of childIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
    await bdDeleteTestBead(epicId, WORKSPACE_ROOT);
    await bdDeleteTestBead(looseId, WORKSPACE_ROOT);
  });

  // ── Test 1 — By Status sidebar shows parent hint on dotted children ──────────
  test('sidebar By Status mode shows ← parent hint on dotted children', async ({ page }) => {
    await page.goto('/');

    // Make sure we're in status mode
    await page.getByTestId('bead-sort-name-status').click();

    // Wait for our child row to be visible (polling interval up to 18s)
    const childRow = page.getByTestId(`issue-${childA}`);
    await expect(childRow).toBeVisible({ timeout: 18000 });

    // Parent hint should be present and show the epic title
    const hint = childRow.getByTestId(`parent-hint-${childA}`);
    await expect(hint).toBeVisible({ timeout: 8000 });
    await expect(hint).toContainText('brat-pack test epic');
  });

  // ── Test 2 — By Epic sidebar groups children, hides closed, shows on toggle ──
  test('sidebar By Epic mode groups children, hides closed, reveals on Show closed', async ({
    page,
  }) => {
    await page.goto('/');

    // Switch to epic mode
    await page.getByTestId('bead-sort-name-epic').click();

    // Epic group container
    const epicGroup = page.getByTestId(`epic-group-${epicId}`);
    await expect(epicGroup).toBeVisible({ timeout: 18000 });

    // Children container
    const childrenContainer = page.getByTestId(`epic-children-${epicId}`);
    await expect(childrenContainer).toBeVisible({ timeout: 8000 });

    // childA, childB, childTen all appear (open children)
    await expect(childrenContainer.getByTestId(`issue-${childA}`)).toBeVisible({ timeout: 8000 });
    await expect(childrenContainer.getByTestId(`issue-${childB}`)).toBeVisible({ timeout: 8000 });
    await expect(childrenContainer.getByTestId(`issue-${childTen}`)).toBeVisible({ timeout: 8000 });

    // Confirm closed child title is NOT visible by default
    const closedRow = childrenContainer.getByTestId(`issue-${childClosed}`);
    await expect(closedRow).not.toBeVisible();

    // Click "Show closed" to reveal it
    const showClosedBtn = page.getByTestId(`show-closed-${epicId}`);
    await expect(showClosedBtn).toBeVisible({ timeout: 5000 });
    await showClosedBtn.click();

    // Now the closed child should appear
    await expect(childrenContainer.getByTestId(`issue-${childClosed}`)).toBeVisible({
      timeout: 5000,
    });
  });

  // ── Test 3 — By Epic sidebar shows loose bead below hairline divider ─────────
  test('sidebar By Epic shows loose section under hairline divider', async ({ page }) => {
    await page.goto('/');

    // Switch to epic mode
    await page.getByTestId('bead-sort-name-epic').click();
    await expect(page.getByTestId(`epic-group-${epicId}`)).toBeVisible({ timeout: 18000 });

    // Divider between epic groups and loose beads
    await expect(page.getByTestId('loose-divider')).toBeVisible({ timeout: 8000 });

    // Loose bead row appears below divider
    await expect(page.getByTestId(`issue-${looseId}`)).toBeVisible({ timeout: 8000 });
  });

  // ── Test 4 — BeadEditor shows parent pill on child; clicking navigates to epic
  test('detail view shows parent pill on a child; clicking navigates to epic', async ({ page }) => {
    await page.goto('/');

    // Switch to epic mode so childA is visible in the sidebar
    await page.getByTestId('bead-sort-name-epic').click();
    await expect(page.getByTestId(`epic-group-${epicId}`)).toBeVisible({ timeout: 18000 });
    await expect(page.getByTestId(`epic-children-${epicId}`)).toBeVisible({ timeout: 8000 });

    // Click childA row to open BeadEditor
    await page.getByTestId(`issue-${childA}`).click();
    await expect(page.getByTestId('bead-editor')).toBeVisible({ timeout: 8000 });

    // Parent pill should be visible and contain the epic ID
    const parentPill = page.getByTestId('bead-editor-parent-pill');
    await expect(parentPill).toBeVisible({ timeout: 8000 });
    await expect(parentPill).toContainText(epicId);

    // Click the parent pill → should navigate to the epic
    await parentPill.click();
    await expect(page.getByTestId('bead-editor')).toBeVisible({ timeout: 8000 });

    // Epic's children block should now appear (since epic has children)
    await expect(page.getByTestId('bead-editor-children')).toBeVisible({ timeout: 8000 });

    // childA should appear in the epic's children block
    await expect(page.getByTestId(`bead-editor-child-${childA}`)).toBeVisible({ timeout: 8000 });
  });

  // ── Test 5 — ListView groups by epic via the SORT=EPIC dimension ─────────────
  test('list view groups by epic when SORT=EPIC', async ({ page }) => {
    await page.goto('/');

    // Navigate to ListView
    await page.getByTestId('panel-toggle-table').click();
    const listView = page.getByTestId('list-view');
    await expect(listView).toBeVisible({ timeout: 8000 });

    // EPIC is a SORT option in the inline sort row (lo-xwj0): click its name to
    // group by epic (the standalone By Status/By Epic toggle was removed).
    await page.getByTestId('list-sort-name-epic').click();

    // Epic header should be visible in list-view-by-epic
    await expect(page.getByTestId('list-view-by-epic')).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId(`epic-header-${epicId}`)).toBeVisible({ timeout: 18000 });
  });

  // ── Test 6 — Epic is a creatable issue type in BeadEditor ────────────────────
  test('epic is a creatable issue type in BeadEditor type dropdown', async ({ page }) => {
    await page.goto('/');

    // Open the loose bead in the editor
    const looseRow = page.getByTestId(`issue-${looseId}`);
    await expect(looseRow).toBeVisible({ timeout: 18000 });
    await looseRow.click();
    // Wait for the loaded editor (bead-editor is present during loading too).
    await expect(page.getByTestId('bead-editor-title')).toBeVisible({ timeout: 15000 });

    // The type selector is a button grid now; 'epic' is one of the choices.
    await expect(page.getByTestId('bead-editor-type-epic')).toBeVisible({ timeout: 5000 });
  });

  // ── Test 7 — View mode persists across reload ─────────────────────────────────
  test('view mode toggle state persists across page reload', async ({ page }) => {
    await page.goto('/');

    // Click epic mode
    await page.getByTestId('bead-sort-name-epic').click();
    await expect(page.getByTestId('bead-sort-name-epic')).toHaveAttribute('aria-pressed', 'true', {
      timeout: 5000,
    });

    // Reload — use domcontentloaded instead of networkidle because the SSE stream
    // keeps a connection open indefinitely
    await page.reload();
    await page.waitForLoadState('domcontentloaded');

    // After reload, epic mode should still be active
    await expect(page.getByTestId('bead-sort-name-epic')).toHaveAttribute('aria-pressed', 'true', {
      timeout: 8000,
    });
  });
});
