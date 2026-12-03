import { test, expect } from '../fixtures';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { teardownAltWorkspace } from '../helpers/alt-workspace';
import { REPO_ROOT, freePort } from '../helpers/dev-process';
import { ensureLoupeWorkspace } from '../helpers/ensure-loupe-workspace';
import { ALT_WS_ROOT } from '../helpers/setup-test-dolt';

/**
 * lo-oy36 — the stranger test's first screen was an error: a fresh clone's
 * `.beads/` holds only issues.jsonl + config.yaml (the shipped demo data), Loupe
 * never initialized it, and /api/issues/all returned 422 ("Could not read
 * workspace config"). Loupe now runs a plain `bd init` for such a seed-only
 * workspace, which imports the jsonl. This spec builds that layout under /tmp
 * and opens it the way a user would.
 */
const API = `http://127.0.0.1:${Number(process.env.PORT || 3013)}`;
const PREFIX = 'e2eseed';
const IDS = [`${PREFIX}-aa1`, `${PREFIX}-bb2`, `${PREFIX}-cc3`];

test.describe('A fresh clone with demo beads opens without an error [lo-oy36]', () => {
  test.describe.configure({ timeout: 120_000 });
  let seedDir = '';
  let seedJsonl = '';

  test.beforeAll(() => {
    seedDir = join(ALT_WS_ROOT, `seed-${Date.now()}`, 'e2e-seedws');
    mkdirSync(join(seedDir, '.beads'), { recursive: true });
    execFileSync('git', ['init', '-q', seedDir]);
    const now = new Date().toISOString();
    const lines = IDS.map((id, i) =>
      JSON.stringify({
        id,
        title: `Demo bead ${i + 1}`,
        description: 'Seed data for lo-oy36',
        status: 'open',
        priority: 2,
        issue_type: 'task',
        created_at: now,
        updated_at: now,
      }),
    );
    seedJsonl = `${lines.join('\n')}\n`;
    writeFileSync(join(seedDir, '.beads', 'issues.jsonl'), seedJsonl);
    writeFileSync(join(seedDir, '.beads', 'config.yaml'), '# demo seed\n');
  });

  test.afterAll(async () => {
    await ensureLoupeWorkspace().catch(() => undefined);
    await teardownAltWorkspace(); // unregisters and deletes everything under ALT_WS_ROOT
  });

  test('switching to it loads the demo beads, and the list shows them with no error', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('response', (r) => {
      if (r.url().includes('/api/') && r.status() === 422) errors.push(r.url());
    });
    try {
      const sw = await fetch(`${API}/api/workspace/switch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: seedDir }),
        signal: AbortSignal.timeout(90_000),
      });
      expect(sw.status).toBe(200);

      // bd really initialized it, with the seed's own prefix, and kept the demo beads.
      const meta = JSON.parse(readFileSync(join(seedDir, '.beads', 'metadata.json'), 'utf-8')) as {
        dolt_database?: string;
      };
      expect(meta.dolt_database).toBeTruthy();
      // The tracked seed file is left exactly as shipped.
      expect(readFileSync(join(seedDir, '.beads', 'issues.jsonl'), 'utf-8')).toBe(seedJsonl);
      const all = await fetch(`${API}/api/issues/all`);
      expect(all.status).toBe(200);
      const body = (await all.json()) as { issues: { id: string }[] };
      expect(body.issues.map((i) => i.id).sort()).toEqual([...IDS].sort());

      await page.goto('/');
      for (const id of IDS) {
        await expect(page.getByTestId(`issue-${id}`)).toBeVisible({ timeout: 20_000 });
      }
      await expect(page.getByText('Could not read workspace config')).toHaveCount(0);
      expect(errors).toEqual([]);
    } finally {
      await ensureLoupeWorkspace();
    }
  });

  test('a server started inside a fresh seed clone answers 200 with the demo beads from its first request', async () => {
    // A second seed folder, opened the way `loupe start` opens the folder it runs in.
    const dir = join(ALT_WS_ROOT, `boot-${Date.now()}`, 'e2e-bootws');
    mkdirSync(join(dir, '.beads'), { recursive: true });
    execFileSync('git', ['init', '-q', dir]);
    writeFileSync(join(dir, '.beads', 'issues.jsonl'), seedJsonl);
    writeFileSync(join(dir, '.beads', 'config.yaml'), '# demo seed\n');
    const home = mkdtempSync(join(tmpdir(), 'loupe-e2e-home-oy36-'));
    const port = await freePort();
    const server = spawn(
      join(REPO_ROOT, 'node_modules', '.bin', 'tsx'),
      [join(REPO_ROOT, 'server', 'src', 'index.ts')],
      {
        cwd: dir,
        detached: true,
        stdio: 'ignore',
        env: { ...process.env, PORT: String(port), LOUPE_OPEN_CWD: '1', LOUPE_HOME: home },
      },
    );
    const statuses: number[] = [];
    try {
      let ids: string[] = [];
      const deadline = Date.now() + 90_000;
      while (Date.now() < deadline) {
        const r = await fetch(`http://127.0.0.1:${port}/api/issues/all`).catch(() => null);
        if (r) {
          statuses.push(r.status);
          if (r.status === 200) {
            ids = ((await r.json()) as { issues: { id: string }[] }).issues.map((i) => i.id);
            if (ids.length > 0) break;
          }
        }
        await new Promise((res) => setTimeout(res, 300));
      }
      expect(ids.sort()).toEqual([...IDS].sort());
      // No answer the UI would show as an error, from the very first request on.
      expect(statuses.filter((s) => s !== 200)).toEqual([]);
      expect(readFileSync(join(dir, '.beads', 'issues.jsonl'), 'utf-8')).toBe(seedJsonl);
    } finally {
      if (server.pid) {
        try {
          process.kill(-server.pid, 'SIGTERM');
        } catch {
          /* already gone */
        }
      }
      rmSync(home, { recursive: true, force: true });
    }
  });
});
