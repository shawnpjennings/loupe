import { test, expect } from '../fixtures';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-4g5f — The By Epic grouping inferred parents from dotted IDs only, so it was
 * blind to bd parent-child dependency edges (children with ordinary non-dotted
 * IDs). The server now surfaces the real `parent` edge (bd list + direct Dolt
 * query) and buildEpicTree groups on it.
 *
 * Fixture: an epic + a standalone (non-dotted) child linked via
 * PUT /api/issues/:id { parent } (bd update --parent — the same path BRAT uses,
 * which also invalidates the issues cache). The OLD code left such a child in
 * "loose"; it must now nest under the epic in By Epic.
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
    body: JSON.stringify({ title, type, priority: 1, description: 'lo-4g5f test' }),
  });
  const body = await resp.json();
  if (!body.id) throw new Error(`createBead failed: ${JSON.stringify(body)}`);
  createdBeadIds.push(body.id);
  return body.id;
}

let epicId: string;
let childId: string;

test.describe('By Epic honors real parent-child deps [lo-4g5f]', () => {
  test.beforeAll(async () => {
    epicId = await createBead('lo-4g5f test epic', 'epic');
    childId = await createBead('lo-4g5f dep child', 'task');
    // Non-dotted parent-child edge via Loupe's own API (invalidates the cache).
    const resp = await fetch(`${BASE_URL}/api/issues/${childId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parent: epicId }),
    });
    expect(resp.ok).toBe(true);
  });

  test.afterAll(async () => {
    for (const id of createdBeadIds) await bdDeleteTestBead(id, WORKSPACE_ROOT);
  });

  test('server resolves real parent_id for a non-dotted dep child', async () => {
    await expect
      .poll(
        async () => {
          const body = await (await fetch(`${BASE_URL}/api/issues/all`)).json();
          const issues: Array<{ id: string; parent_id?: string }> = body.issues ?? body;
          return issues.find((i) => i.id === childId)?.parent_id;
        },
        { timeout: 15000 },
      )
      .toBe(epicId);
  });

  test('By Epic nests the dep child under its epic', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('bead-sort-name-epic').click();

    const group = page.getByTestId(`epic-group-${epicId}`);
    await expect(group).toBeVisible({ timeout: 15000 });

    // The non-dotted child appears inside the epic's children, not in loose.
    const childInGroup = group.locator(
      `[data-testid="issue-${childId}"], [data-testid="bead-row-${childId}"]`,
    );
    await expect(childInGroup).toHaveCount(1);
  });
});
