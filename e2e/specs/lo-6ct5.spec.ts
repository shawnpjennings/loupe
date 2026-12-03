import { test, expect } from '../fixtures';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

/**
 * lo-6ct5 — GET /api/issues/all was taking ~28s because it shelled out to the
 * slow `bd list --json --all` on every request with zero caching. The fix is a
 * stale-while-revalidate cache (server/src/services/issues-cache.ts). A warm
 * read must now be effectively instant; pre-fix it was ~28s.
 */
const WARM_BUDGET_MS = 2500;

test.describe('lo-6ct5 — /api/issues/all cached response', () => {
  const createdBeadIds: string[] = [];

  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  test('warm GET /api/issues/all responds well under the budget', async ({ request }) => {
    // The first call may pay a one-time cold-miss fetch — warm the cache here
    // without timing it. Every later read is served from the cache.
    const warmup = await request.get(`${BASE_URL}/api/issues/all`);
    expect(warmup.ok()).toBe(true);
    const warmupBody = await warmup.json();
    expect(Array.isArray(warmupBody.issues)).toBe(true);

    // Three consecutive warm reads — each must be far below the 2-3s target.
    for (let i = 0; i < 3; i++) {
      const start = Date.now();
      const resp = await request.get(`${BASE_URL}/api/issues/all`);
      const elapsed = Date.now() - start;
      expect(resp.ok()).toBe(true);
      const body = await resp.json();
      expect(Array.isArray(body.issues)).toBe(true);
      expect(body.issues.length).toBeGreaterThan(0);
      expect(elapsed).toBeLessThan(WARM_BUDGET_MS);
    }
  });

  test('a newly created bead converges into /api/issues/all (cache invalidation)', async ({
    request,
  }) => {
    const title = `lo-6ct5 cache-invalidation probe ${Date.now()}`;
    const createResp = await request.post(`${BASE_URL}/api/issues`, {
      data: { title, type: 'task', priority: 3 },
    });
    expect(createResp.ok()).toBe(true);
    const created = (await createResp.json()) as { id: string };
    expect(created.id).toBeTruthy();
    createdBeadIds.push(created.id);

    // Creating a bead invalidates the cache and triggers a background refresh.
    // The new bead must converge into /api/issues/all — i.e. the cache cannot
    // stay stale forever after a mutation.
    await expect
      .poll(
        async () => {
          const resp = await request.get(`${BASE_URL}/api/issues/all`);
          const body = (await resp.json()) as { issues: Array<{ id: string }> };
          return body.issues.some((b) => b.id === created.id);
        },
        { timeout: 60_000, intervals: [500, 1000, 2000] },
      )
      .toBe(true);
  });
});
