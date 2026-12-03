import { test, expect } from '@playwright/test';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-hy9v — GET /api/issues/:id for a deleted bead returned 503 "Failed to
 * fetch bead": the route's not-found match ('not found' / 'No issue') missed
 * bd 1.0's 'no issue found matching "<id>"' wording, so clients could not
 * tell "gone" from "backend unavailable". API-level: no UI surface.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const API = `http://127.0.0.1:${Number(process.env.PORT || 3002)}`;
const createdIds: string[] = [];

test.describe('lo-hy9v: a deleted or missing bead is 404, not 503', () => {
  test.describe.configure({ timeout: 90_000 });

  test.afterAll(async () => {
    // Backstop: the test deletes its bead itself; this only matters if it failed first.
    for (const id of createdIds) await bdDeleteTestBead(id, WORKSPACE_ROOT);
  });

  test('GET /api/issues/<deleted id> returns 404 "Bead not found"', async ({ request }) => {
    const created = await request.post(`${API}/api/issues`, {
      data: { title: `lo-hy9v deleted-bead probe ${Date.now()}`, type: 'bug', priority: 4 },
    });
    expect(created.ok()).toBe(true);
    const { id } = (await created.json()) as { id: string };
    createdIds.push(id);

    // Exists → 200.
    const live = await request.get(`${API}/api/issues/${id}`);
    expect(live.status()).toBe(200);

    const del = await request.delete(`${API}/api/issues/${id}`);
    expect(del.ok()).toBe(true);

    const gone = await request.get(`${API}/api/issues/${id}`);
    expect(gone.status()).toBe(404);
    expect(((await gone.json()) as { error: string }).error).toBe('Bead not found');
  });

  test('GET /api/issues/<never-existed id> returns 404 "Bead not found"', async ({ request }) => {
    const res = await request.get(`${API}/api/issues/lo-hy9vnope${Date.now().toString(36)}`);
    expect(res.status()).toBe(404);
    expect(((await res.json()) as { error: string }).error).toBe('Bead not found');
  });

  test('PUT and DELETE on a missing bead return 404 too', async ({ request }) => {
    const missing = `lo-hy9vnope${Date.now().toString(36)}`;
    const put = await request.put(`${API}/api/issues/${missing}`, { data: { title: 'x' } });
    expect(put.status()).toBe(404);
    expect(((await put.json()) as { error: string }).error).toBe('Bead not found');

    const del = await request.delete(`${API}/api/issues/${missing}`);
    expect(del.status()).toBe(404);
    expect(((await del.json()) as { error: string }).error).toBe('Bead not found');
  });
});
