import { test, expect } from '../fixtures';
import { bdShowJson, bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-3lz1 — POST /api/issues must pass an explicit `id` through to `bd create --id`.
 *
 * Before this fix Loupe silently dropped body.id and let bd auto-generate, so a
 * client that asked for `proj-foo` got `proj-3hqm`. This spec proves the id
 * now round-trips, and that omitting id still auto-generates (no regression).
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const API_BASE = `http://localhost:${process.env.PORT || 3002}`;

const createdBeadIds: string[] = [];

test.describe('lo-3lz1 — explicit id passthrough to bd create --id', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  test('POST with explicit id creates a bead with that exact id', async ({ request }) => {
    const explicitId = `lo-e2e3lz1t${Date.now()}`;
    // Best-effort: clear any leftover from a prior aborted run.
    await bdDeleteTestBead(explicitId, WORKSPACE_ROOT);

    const res = await request.post(`${API_BASE}/api/issues`, {
      data: {
        id: explicitId,
        title: 'lo-3lz1 explicit-id spec',
        description: 'Spec-created bead exercising explicit id passthrough.',
        type: 'task',
        priority: 3,
        labels: ['lo-3lz1-spec'],
      },
    });
    expect(res.ok()).toBe(true);
    const json = (await res.json()) as { id: string; success: boolean };
    expect(json.success).toBe(true);
    // The returned id is the one we asked for, not an auto-generated one.
    expect(json.id).toBe(explicitId);
    createdBeadIds.push(json.id);

    // GET the bead back — it exists under the explicit id.
    const getRes = await request.get(`${API_BASE}/api/issues/${explicitId}`);
    expect(getRes.ok()).toBe(true);

    const bead = await bdShowJson(explicitId, WORKSPACE_ROOT);
    expect(bead.id).toBe(explicitId);
    expect(bead.title).toBe('lo-3lz1 explicit-id spec');
  });

  test('POST without id still auto-generates (no regression)', async ({ request }) => {
    const res = await request.post(`${API_BASE}/api/issues`, {
      data: {
        title: `lo-3lz1 auto-id spec ${Date.now()}`,
        type: 'task',
        priority: 3,
        labels: ['lo-3lz1-spec'],
      },
    });
    expect(res.ok()).toBe(true);
    const json = (await res.json()) as { id: string; success: boolean };
    expect(json.success).toBe(true);
    // Auto-generated id matches the workspace prefix shape.
    expect(json.id).toMatch(/^lo-\w+$/);
    createdBeadIds.push(json.id);
  });

  test('blank/whitespace id is ignored and falls back to auto-generate', async ({ request }) => {
    const res = await request.post(`${API_BASE}/api/issues`, {
      data: {
        id: '   ',
        title: `lo-3lz1 blank-id spec ${Date.now()}`,
        type: 'task',
        priority: 3,
        labels: ['lo-3lz1-spec'],
      },
    });
    expect(res.ok()).toBe(true);
    const json = (await res.json()) as { id: string; success: boolean };
    expect(json.success).toBe(true);
    expect(json.id).toMatch(/^lo-\w+$/);
    createdBeadIds.push(json.id);
  });
});
