import { test, expect } from '../fixtures';
import { bdShowJson } from '../helpers/bd-helpers';
import { useBeadCleanup, createTrackedBead } from '../helpers/bead-cleanup';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-fnxh — e2e specs were leaking persistent BEADS issues (no afterAll
 * cleanup), polluting the workspace. Audit confirmed every spec that actually
 * persists a bead now registers its ids and deletes them in afterAll, and
 * fixtures.ts pins the workspace to loupe so creations can't land in another workspace.
 *
 * This spec guards the shared cleanup helper that future specs should use so
 * the leak can't recur: createTrackedBead auto-registers, useBeadCleanup tears
 * down. The full-suite before/after bead count is the no-leak proof.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

test.describe('lo-fnxh — test beads are tracked and cleaned up', () => {
  const beads = useBeadCleanup(WORKSPACE_ROOT);

  test('createTrackedBead creates a bead and registers it for afterAll cleanup', async ({
    request,
  }) => {
    const before = beads.length;
    const id = await createTrackedBead(
      request,
      BASE_URL,
      { title: 'lo-fnxh cleanup-helper bead', type: 'task', priority: 2 },
      beads,
    );

    expect(id).toMatch(/^lo-\w+$/);
    // The id is registered so afterAll will delete it — no manual bookkeeping.
    expect(beads).toContain(id);
    expect(beads.length).toBe(before + 1);

    // The bead really exists (so cleanup is actually doing work).
    const bead = await bdShowJson(id, WORKSPACE_ROOT);
    expect(bead.id).toBe(id);
  });
});
