import { test, expect } from '../fixtures';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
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
      priority: 1,
      labels: ['e2e-test'],
      description: '## Steps to Reproduce\n1. Open app\n\n## Expected Behavior\nIt works',
    }),
  });
  const body = await resp.json();
  createdBeadIds.push(body.id);
  return body.id;
}

test.describe('Duplicate bead button [lo-7lu]', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  test('Duplicate button is visible in bead editor and creates a new bead', async ({ page }) => {
    const beadId = await createTestBead('lo-7lu duplicate test bead');

    await page.goto('/');

    // Wait for sidebar to load and find our bead
    const sidebar = page.getByTestId('recent-issues');
    await expect(sidebar).toBeVisible({ timeout: 10000 });

    const row = page.getByTestId(`issue-${beadId}`);
    try {
      await expect(row).toBeVisible({ timeout: 18000 });
    } catch {
      await page.reload();
      await expect(sidebar).toBeVisible({ timeout: 10000 });
      await expect(row).toBeVisible({ timeout: 18000 });
    }

    // Click bead title to open editor
    const beadTitle = row.locator('span.text-xs.font-body');
    await beadTitle.click();

    // Bead editor should open
    const editor = page.getByTestId('bead-editor');
    await expect(editor).toBeVisible({ timeout: 5000 });

    // Duplicate button should be visible
    const dupBtn = page.getByTestId('bead-editor-duplicate');
    await expect(dupBtn).toBeVisible();
    await expect(dupBtn).toContainText('Duplicate');

    // Click duplicate
    await dupBtn.click();

    // Toast should appear with the new bead ID
    const toast = page.locator('text=/Duplicated as lo-/');
    await expect(toast).toBeVisible({ timeout: 10000 });

    // Extract new bead ID from toast text for cleanup
    const toastText = await toast.textContent();
    const match = toastText?.match(/lo-\w+/);
    if (match) {
      createdBeadIds.push(match[0]);
    }

    // Verify the duplicate was created via API
    if (match) {
      const resp = await fetch(`${BASE_URL}/api/issues/${match[0]}`);
      expect(resp.ok).toBe(true);
      const newBead = await resp.json();
      expect(newBead.title).toBe('Copy of lo-7lu duplicate test bead');
      expect(newBead.status).toBe('open');
      expect(newBead.priority).toBe(1);
      // Description should not contain image references
      expect(newBead.description ?? '').not.toMatch(/!\[.*\]\(.*\)/);
    }
  });
});
