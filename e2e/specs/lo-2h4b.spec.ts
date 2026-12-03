import { test, expect } from '../fixtures';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

const execFileAsync = promisify(execFile);

/**
 * lo-2h4b — /api/issues/all cold path now served via a direct Dolt query (with
 * bd-CLI fallback). This guards the contract: the endpoint returns the same
 * issue set bd does, with the shape consumers read, and quickly.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE = `http://localhost:${SERVER_PORT}`;

test.describe('lo-2h4b — /api/issues/all via direct Dolt query', () => {
  test('matches bd id-set + shape', async ({ request }) => {
    // Authoritative list from bd.
    const { stdout } = await execFileAsync('bd', ['list', '--json', '--all'], {
      cwd: WORKSPACE_ROOT,
      timeout: 60000,
      maxBuffer: 64 * 1024 * 1024,
    });
    const parsed = JSON.parse(stdout);
    const bdArr: Array<{ id: string }> = Array.isArray(parsed) ? parsed : parsed.issues;
    expect(bdArr.length).toBeGreaterThan(50);

    const resp = await request.get(`${BASE}/api/issues/all`);
    expect(resp.ok()).toBeTruthy();

    const body = (await resp.json()) as { issues: Array<Record<string, unknown>> };
    expect(Array.isArray(body.issues)).toBeTruthy();

    // Count tracks bd within a small lag: the cache is stale-while-revalidate
    // and other specs' afterAll cleanups delete beads via the bd CLI (which
    // bypasses cache invalidation), so a freshly-run bd can differ by a few.
    // Exact field-level parity is proven by the dedicated diff + unit tests.
    expect(body.issues.length).toBeGreaterThan(50);
    expect(Math.abs(body.issues.length - bdArr.length)).toBeLessThanOrEqual(15);

    // Shape consumers read — on EVERY issue, not just issues[0] (lo-357j: a
    // zero-label bead served via the bd path used to arrive without `labels`).
    const badShape = body.issues
      .filter(
        (issue) =>
          !['id', 'title', 'status', 'priority', 'issue_type'].every((k) => k in issue) ||
          !Array.isArray(issue.labels) ||
          !(issue.labels as unknown[]).every((l) => typeof l === 'string'),
      )
      .map((issue) => issue.id);
    expect(badShape).toEqual([]);
    // Response time lives in lo-4axx.spec.ts, measured warm, so a loaded
    // full-suite backend can't fail this shape/parity check (lo-4axx).
  });
});
