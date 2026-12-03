import { test, expect } from '../fixtures';

/**
 * lo-4axx — /api/issues/all response time, split out of lo-2h4b. lo-2h4b timed
 * the first request of its run, which under a loaded full suite is often a
 * cold cache refresh through Dolt and blew its 3s budget at random. Here the
 * cache is warmed first, and the budget applies to what the UI actually hits:
 * warm reads (stale-while-revalidate keeps them on the cache).
 */
const BASE = `http://localhost:${Number(process.env.PORT || 3002)}`;

test.describe('lo-4axx — /api/issues/all is fast once warm', () => {
  test('three warm reads each answer in under 3s', async ({ request }) => {
    const warm = await request.get(`${BASE}/api/issues/all`, { timeout: 60_000 });
    expect(warm.ok()).toBeTruthy();

    for (let i = 0; i < 3; i++) {
      const t = Date.now();
      const resp = await request.get(`${BASE}/api/issues/all`);
      const ms = Date.now() - t;
      expect(resp.ok()).toBeTruthy();
      expect(ms).toBeLessThan(3000);
    }
  });
});
