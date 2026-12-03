import { test, expect } from '../fixtures';

const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

/**
 * lo-47j9 — the server vitest suite carried 5 stale failures, a permanent
 * baseline of red that hides real regressions. 1 was a stale bd-cli assertion
 * (commit 1522652); 3 were workspace-validation tests asserting backend-field
 * strictness that commit 4cd5dcf deliberately removed; 1 was a genuine bug —
 * isValidBeadsWorkspace accepted a JSON-array metadata.json as valid.
 *
 * This spec exercises isValidBeadsWorkspace end-to-end: GET /api/workspace/list
 * reports a `valid` flag per registered workspace, computed by that function.
 */
test.describe('lo-47j9 — workspace validation via API', () => {
  test('the active workspace validates as a real beads workspace', async ({ request }) => {
    const wsResp = await request.get(`${BASE_URL}/api/workspace`);
    expect(wsResp.ok()).toBe(true);
    const active = (await wsResp.json()) as { root: string };
    expect(active.root).toBeTruthy();

    const listResp = await request.get(`${BASE_URL}/api/workspace/list`);
    expect(listResp.ok()).toBe(true);
    const body = (await listResp.json()) as {
      workspaces: Array<{ path: string; valid: boolean }>;
    };
    expect(Array.isArray(body.workspaces)).toBe(true);
    expect(body.workspaces.length).toBeGreaterThan(0);

    // Every entry must carry a boolean `valid` flag from isValidBeadsWorkspace.
    for (const ws of body.workspaces) {
      expect(typeof ws.valid).toBe('boolean');
    }

    // The active workspace has a real .beads/ with an object metadata.json —
    // isValidBeadsWorkspace must accept it.
    const entry = body.workspaces.find((w) => w.path === active.root);
    expect(entry, 'active workspace should appear in the registry').toBeTruthy();
    expect(entry?.valid).toBe(true);
  });
});
