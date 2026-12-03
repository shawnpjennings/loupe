import { test, expect } from '../fixtures';
import { hasProjectTracker, trackerBd } from '../helpers/tracker-bd';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';

const execFileAsync = promisify(execFile);

/**
 * lo-bk26 — on 2026-10-02 a timed-out `bd config get issue_prefix` made the
 * server run `bd init --prefix loupe- --force` on the REAL Loupe repo,
 * swapping it onto a fresh embedded store. ensureBeadsInitialized must never
 * re-initialize a workspace whose prefix read fails while a beads database
 * exists. (The pre-fix code, run through this same probe, created
 * .beads/embeddeddolt and rewrote metadata.json.)
 */
const WORKSPACE_ROOT = join(__dirname, '..', '..');
const SERVER_DIR = join(WORKSPACE_ROOT, 'server');
const DOLT_MANAGER = join(SERVER_DIR, 'src', 'services', 'dolt-manager.ts');

const tempDirs: string[] = [];

test.describe('Failed prefix read never re-initializes a beads workspace [lo-bk26]', () => {
  test.afterAll(() => {
    for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
  });

  test('unreachable Dolt → workspace left untouched, no embedded store created', async () => {
    test.setTimeout(90_000);
    const root = mkdtempSync(join(tmpdir(), 'lo-bk26-ws-'));
    tempDirs.push(root);
    mkdirSync(join(root, '.beads'));
    // A real-looking server-mode workspace whose Dolt port nobody listens on,
    // so `bd config get issue_prefix` genuinely fails.
    const meta =
      '{"database":"dolt","backend":"dolt","dolt_mode":"server","dolt_server_port":3999,"dolt_database":"beads_probe"}\n';
    writeFileSync(join(root, '.beads', 'metadata.json'), meta);

    const probeDir = mkdtempSync(join(tmpdir(), 'lo-bk26-probe-'));
    tempDirs.push(probeDir);
    const probe = join(probeDir, 'probe.mts');
    writeFileSync(
      probe,
      `const mod = await import(${JSON.stringify(DOLT_MANAGER)});\n` +
        `await mod.ensureBeadsInitialized(${JSON.stringify(root)});\n`,
    );
    await execFileAsync('npx', ['tsx', probe], { cwd: SERVER_DIR, timeout: 75_000 });

    expect(readFileSync(join(root, '.beads', 'metadata.json'), 'utf-8')).toBe(meta);
    expect(existsSync(join(root, '.beads', 'embeddeddolt'))).toBe(false);
    expect(existsSync(join(root, '.beads', 'config.yaml'))).toBe(false);
  });

  test('the real workspace keeps its lo prefix and the app still lists its beads', async ({
    page,
  }) => {
    // The project's real tracker, wherever it lives (lo-od5g); a public clone has none.
    if (hasProjectTracker()) {
      expect(trackerBd(['config', 'get', 'issue_prefix']).trim()).toBe('lo');
    }

    // The test server's own workspace (lo-od5g) starts empty: give it one bead to list.
    const created = await fetch(`http://127.0.0.1:${Number(process.env.PORT || 3013)}/api/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'lo-bk26 listed bead',
        type: 'task',
        priority: 3,
        description: 'x',
      }),
      signal: AbortSignal.timeout(90_000),
    });
    expect(created.status).toBeLessThan(300);
    const listedId = String(((await created.json()) as { id: string }).id);
    expect(listedId).toMatch(/^lo-/);

    await page.goto('/');
    const recent = page.getByTestId('recent-issues');
    await expect(recent).toBeVisible({ timeout: 30_000 });
    await expect(recent.getByTestId(`issue-${listedId}`)).toBeVisible({ timeout: 30_000 });
    await bdDeleteTestBead(listedId, TEST_WORKSPACE);
    await expect(recent).not.toContainText(/\bloupe-[a-z0-9]{2,4}\b/);
  });
});
