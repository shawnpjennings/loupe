import { test, expect } from '../fixtures';
import { resetShellStorage } from '../helpers/reset-shell-storage';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { waitForBeadRow } from '../helpers/wait-for-bead';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-hhm1: Brat title was being squeezed out by the parent-hint width in
 * sidebar By Status mode. The hint had flex-shrink-0 so it claimed its full
 * intrinsic width regardless of how long the parent title was, leaving the
 * brat's own title with almost no space.
 *
 * Fix: brat title gets flex-1 + min-w-0 so it claims available space first
 * and truncates cleanly. Parent hint gets max-w-[35%] + truncate + a title
 * attribute so the full parent title is reachable on hover.
 */

// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;
const createdIds: string[] = [];

async function createEpicViaApi(title: string): Promise<string> {
  const resp = await fetch(`${BASE_URL}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      type: 'epic',
      priority: 2,
      description: 'lo-hhm1-test',
    }),
  });
  const body = await resp.json();
  if (!body.id) throw new Error(`createEpicViaApi failed: ${JSON.stringify(body)}`);
  return body.id as string;
}

async function createChildViaApi(parentId: string): Promise<string> {
  const resp = await fetch(`${BASE_URL}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'lo-hhm1 child short title',
      parent: parentId,
      priority: 2,
      description: 'lo-hhm1-test',
    }),
  });
  const body = await resp.json();
  if (!body.id) throw new Error(`createChildViaApi failed: ${JSON.stringify(body)}`);
  return body.id as string;
}

test.describe('lo-hhm1 — brat title not squeezed by parent hint', () => {
  test.afterAll(async () => {
    for (const id of createdIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  test('brat title gets flex-1 + min-w-0; parent hint capped + truncates + has tooltip', async ({
    page,
  }) => {
    const epicTitle = `lo-hhm1 absurdly long parent epic title that would otherwise dominate the row width ${Date.now()}`;
    const epicId = await createEpicViaApi(epicTitle);
    const childId = await createChildViaApi(epicId);
    createdIds.push(childId, epicId);

    await resetShellStorage(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await waitForBeadRow(page, childId);

    const sidebar = page.getByTestId('recent-issues');
    await sidebar.getByTestId('bead-sort-name-status').click();

    const row = sidebar.getByTestId(`issue-${childId}`);
    await expect(row).toBeVisible({ timeout: 18_000 });

    // Locate spans by their content (more stable than positional .first()).
    const titleSpan = row.locator('span', { hasText: 'lo-hhm1 child short title' });
    const hintSpan = row.getByTestId(`parent-hint-${childId}`);

    await expect(titleSpan).toBeVisible();
    await expect(hintSpan).toBeVisible({ timeout: 10_000 });

    // Structural fix: the brat title must claim flex space (flex-1) and
    // permit truncation in a flex parent (min-w-0). Without these, the
    // parent-hint's intrinsic width squeezed the brat title to a few chars.
    const titleClasses = (await titleSpan.getAttribute('class')) ?? '';
    expect(titleClasses).toMatch(/\bflex-1\b/);
    expect(titleClasses).toMatch(/\bmin-w-0\b/);
    expect(titleClasses).toMatch(/\btruncate\b/);

    // Parent hint must NOT have flex-shrink-0 (the bug) and MUST cap + truncate.
    const hintClasses = (await hintSpan.getAttribute('class')) ?? '';
    expect(hintClasses).not.toMatch(/flex-shrink-0/);
    expect(hintClasses).toMatch(/\btruncate\b/);
    expect(hintClasses).toMatch(/max-w-\[/); // arbitrary max-width cap, e.g. max-w-[35%]

    // The full parent title must be reachable via title attribute when truncated.
    const titleAttr = await hintSpan.getAttribute('title');
    expect(titleAttr).toContain(epicTitle.slice(0, 40));
  });
});
