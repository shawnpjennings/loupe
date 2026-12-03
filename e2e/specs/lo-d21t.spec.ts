import { test, expect } from '../fixtures';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { teardownAltWorkspace } from '../helpers/alt-workspace';
import { ensureLoupeWorkspace } from '../helpers/ensure-loupe-workspace';
import { ALT_WS_ROOT } from '../helpers/setup-test-dolt';

/**
 * lo-d21t — stranger test run 2 found that the first `npm run dev` on a fresh
 * clone rewrote and staged the user's AGENTS.md, .claude/settings.json and
 * .gitignore and pointed git's core.hooksPath at .beads/hooks: Loupe's first-run
 * `bd init` installed bd's agent integration. Every bd init Loupe runs now
 * passes --skip-agents --skip-hooks.
 */
const API = `http://127.0.0.1:${Number(process.env.PORT || 3013)}`;
const FILES: Record<string, string> = {
  'AGENTS.md': '# Agents\n\nThe project owner wrote this.\n',
  '.gitignore': 'node_modules/\n',
  '.claude/settings.json': '{\n  "permissions": {}\n}\n',
};

test.describe("Opening a seed clone doesn't rewrite the user's agent files or git hooks [lo-d21t]", () => {
  test.describe.configure({ timeout: 120_000 });

  test.afterAll(async () => {
    await ensureLoupeWorkspace().catch(() => undefined);
    await teardownAltWorkspace();
  });

  test('AGENTS.md, .claude/settings.json, .gitignore unchanged; core.hooksPath unset', async () => {
    const dir = join(ALT_WS_ROOT, `d21t-${Date.now()}`, 'e2e-d21tws');
    mkdirSync(join(dir, '.beads'), { recursive: true });
    mkdirSync(join(dir, '.claude'), { recursive: true });
    for (const [f, body] of Object.entries(FILES)) writeFileSync(join(dir, f), body);
    const now = new Date().toISOString();
    writeFileSync(
      join(dir, '.beads', 'issues.jsonl'),
      `${JSON.stringify({ id: 'e2ed21t-aa1', title: 'Demo', status: 'open', priority: 2, issue_type: 'task', created_at: now, updated_at: now })}\n`,
    );
    writeFileSync(join(dir, '.beads', 'config.yaml'), '# demo seed\n');
    const git = (...args: string[]) =>
      execFileSync('git', ['-C', dir, ...args], { encoding: 'utf-8' });
    git('init', '-q');
    git('add', '-A');
    git('-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-qm', 'seed');

    try {
      const sw = await fetch(`${API}/api/workspace/switch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: dir }),
        signal: AbortSignal.timeout(90_000),
      });
      expect(sw.status).toBe(200);
      const all = (await (await fetch(`${API}/api/issues/all`)).json()) as {
        issues: { id: string }[];
      };
      expect(all.issues.map((i) => i.id)).toEqual(['e2ed21t-aa1']);

      for (const [f, body] of Object.entries(FILES)) {
        expect(readFileSync(join(dir, f), 'utf-8'), f).toBe(body);
      }
      // No commit was made in the user's repo (bd init commits unless --setup-exclude).
      expect(git('rev-list', '--count', 'HEAD').trim()).toBe('1');
      const hooksPath = spawnSync('git', ['-C', dir, 'config', '--local', 'core.hooksPath'], {
        encoding: 'utf-8',
      });
      expect(hooksPath.stdout.trim()).toBe('');
      // Nothing of the user's is staged or modified beyond bd's own jsonl export (lo-sacp).
      const changed = git('status', '--porcelain')
        .split('\n')
        .filter(Boolean)
        .map((l) => l.slice(3));
      for (const f of Object.keys(FILES)) expect(changed).not.toContain(f);
    } finally {
      await ensureLoupeWorkspace();
    }
  });
});
