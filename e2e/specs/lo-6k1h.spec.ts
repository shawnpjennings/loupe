import { test, expect } from '../fixtures';
import { execFileSync } from 'node:child_process';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-6k1h — every /health, /api/issues/recent, /api/issues/all and Create ran
 * bdHealthCheck, which shelled out `bd config get issue_prefix` (+ `bd
 * --version`) per request. On a sluggish Dolt these piled up (14 concurrent
 * procs in the 2026-07-06 lockup). The check is now cached per workspace and
 * single-flight, so a burst of requests spawns at most one.
 */
const SERVER_PORT = Number(process.env.PORT || 3002);
const API = `http://127.0.0.1:${SERVER_PORT}`;
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;

/** PID of the process listening on the test server's port. */
function serverPid(): number {
  const out = execFileSync('ss', ['-ltnpH', `sport = :${SERVER_PORT}`], { encoding: 'utf-8' });
  const m = out.match(/pid=(\d+)/);
  if (!m) throw new Error(`no listener on :${SERVER_PORT}`);
  return Number(m[1]);
}

/** Live `bd config get issue_prefix` children of the test server (not the user's app). */
function prefixReadChildren(pid: number): number {
  try {
    const out = execFileSync('pgrep', ['-P', String(pid), '-f', 'config get issue_prefix'], {
      encoding: 'utf-8',
    });
    return out.trim().split('\n').filter(Boolean).length;
  } catch {
    return 0; // pgrep exits 1 when nothing matches
  }
}

test.describe('bd health check is cached + single-flight [lo-6k1h]', () => {
  test('a burst of 40 health-checked requests spawns at most one prefix read', async ({
    request,
  }) => {
    test.setTimeout(90_000);
    const pid = serverPid();

    // Start from a cold cache so the burst itself has to coalesce.
    await request.post(`${API}/api/workspace/switch`, { data: { path: WORKSPACE_ROOT } });

    let peak = 0;
    let sampling = true;
    const sampler = (async () => {
      while (sampling) {
        peak = Math.max(peak, prefixReadChildren(pid));
        await new Promise((r) => setTimeout(r, 15));
      }
    })();

    const burst = Array.from({ length: 40 }, (_, i) =>
      request.get(i % 2 ? `${API}/health` : `${API}/api/issues/recent`),
    );
    const responses = await Promise.all(burst);
    sampling = false;
    await sampler;

    for (const r of responses) expect(r.ok(), r.url()).toBe(true);
    expect(
      peak,
      'concurrent `bd config get issue_prefix` children during the burst',
    ).toBeLessThanOrEqual(1);

    // Warm cache: a second burst spawns none at all.
    let warmPeak = 0;
    sampling = true;
    const warmSampler = (async () => {
      while (sampling) {
        warmPeak = Math.max(warmPeak, prefixReadChildren(pid));
        await new Promise((r) => setTimeout(r, 15));
      }
    })();
    await Promise.all(Array.from({ length: 40 }, () => request.get(`${API}/health`)));
    sampling = false;
    await warmSampler;
    expect(warmPeak).toBe(0);
  });

  test('the app still loads and lists beads with the cached check', async ({ page }) => {
    await page.goto('/');
    const recent = page.getByTestId('recent-issues');
    await expect(recent).toBeVisible({ timeout: 30_000 });
    await expect(recent.locator('[data-testid^="issue-lo-"]').first()).toBeVisible({
      timeout: 30_000,
    });
  });
});
