import { test, expect } from '../fixtures';
import { bdShowJson, bdDeleteTestBead, bdDeleteByExactTitles } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-ca3w — UI-create specs leaked beads (e.g. lo-9szh) when the success panel
 * timed out AFTER the server had already created the bead: the ID was never
 * read, so afterAll had nothing to delete. bdDeleteByExactTitles is the
 * fallback; it must delete by EXACT title and never touch a bead whose title
 * merely contains the test title.
 */

// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const API_BASE = `http://localhost:${process.env.PORT || 3002}`;

const createdBeadIds: string[] = [];
const createdTitles: string[] = [];

async function beadExists(id: string): Promise<boolean> {
  try {
    const bead = await bdShowJson(id, WORKSPACE_ROOT);
    return bead.id === id;
  } catch {
    return false;
  }
}

test.describe('Title sweep cleans up beads whose ID was never recorded [lo-ca3w]', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
    await bdDeleteByExactTitles(createdTitles, WORKSPACE_ROOT);
  });

  test('UI-created bead with an unrecorded ID is swept by exact title; superstring decoy survives', async ({
    page,
  }) => {
    const title = `lo-ca3w orphan ${Date.now()}`;
    createdTitles.push(title);

    // Decoy whose title CONTAINS the test title — bd's --title filter is a
    // substring match, so this is what an unsafe sweep would wrongly delete.
    const decoyReq = await fetch(`${API_BASE}/api/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: `${title} keep-me`, type: 'task', priority: 4 }),
    });
    expect(decoyReq.ok).toBe(true);
    const decoy = (await decoyReq.json()) as { id: string };
    createdBeadIds.push(decoy.id);

    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('issue-title').fill(title);
    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.getByTestId('create-bead').click();
    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 30000 });

    // Read the ID only to assert on it — deliberately NOT pushed to
    // createdBeadIds, simulating the timed-out-success-panel leak.
    const orphanId = ((await page.getByTestId('created-bead-id').textContent()) || '').trim();
    expect(orphanId).toMatch(/^lo-\w+$/);
    expect(await beadExists(orphanId)).toBe(true);

    const deleted = await bdDeleteByExactTitles([title], WORKSPACE_ROOT);

    expect(deleted).toEqual([orphanId]);
    expect(await beadExists(orphanId)).toBe(false);
    expect(await beadExists(decoy.id)).toBe(true);
  });
});
