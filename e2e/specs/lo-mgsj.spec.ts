import { test, expect } from '../fixtures';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { teardownAltWorkspace } from '../helpers/alt-workspace';
import { ensureLoupeWorkspace } from '../helpers/ensure-loupe-workspace';
import { ALT_WS_ROOT } from '../helpers/setup-test-dolt';

/**
 * lo-mgsj — Loupe's automatic `bd init` (first open of a seed clone) let bd 1.0.3
 * replace and stage the repo's `.beads/.gitignore`, and `--setup-exclude` added
 * `**\/SESSION*.md` and `**\/RECOVERY*.md` to `.git/info/exclude`, hiding the
 * user's own untracked files of those names.
 */
const API = `http://127.0.0.1:${Number(process.env.PORT || 3013)}`;
const REPO_ROOT = join(__dirname, '..', '..');

test.describe("Opening a seed clone leaves .beads/.gitignore and git's exclude list alone [lo-mgsj]", () => {
  test.describe.configure({ timeout: 180_000 });

  test.afterAll(async () => {
    await ensureLoupeWorkspace().catch(() => undefined);
    await teardownAltWorkspace();
  });

  test('.beads/.gitignore unchanged + unstaged; SESSION_NOTES.md still untracked; bead create works', async ({
    page,
  }) => {
    const dir = join(ALT_WS_ROOT, `mgsj-${Date.now()}`, 'e2e-mgsjws');
    mkdirSync(join(dir, '.beads'), { recursive: true });
    copyFileSync(join(REPO_ROOT, '.beads', '.gitignore'), join(dir, '.beads', '.gitignore'));
    const gitignoreBefore = readFileSync(join(dir, '.beads', '.gitignore'), 'utf-8');
    writeFileSync(join(dir, '.beads', 'config.yaml'), '# demo seed\n');
    const now = new Date().toISOString();
    writeFileSync(
      join(dir, '.beads', 'issues.jsonl'),
      `${JSON.stringify({ id: 'e2emgsj-aa1', title: 'Demo', status: 'open', priority: 2, issue_type: 'task', created_at: now, updated_at: now })}\n`,
    );
    const git = (...args: string[]) =>
      execFileSync('git', ['-C', dir, ...args], { encoding: 'utf-8' });
    git('init', '-q');
    git('add', '-A');
    git('-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-qm', 'seed');
    // The user's own untracked notes file, which must stay visible to git.
    writeFileSync(join(dir, 'SESSION_NOTES.md'), '# my notes\n');

    try {
      const sw = await fetch(`${API}/api/workspace/switch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: dir }),
        signal: AbortSignal.timeout(90_000),
      });
      expect(sw.status).toBe(200);

      // The seed init ran (the database exists and serves the seed bead).
      const all = (await (await fetch(`${API}/api/issues/all`)).json()) as {
        issues: { id: string }[];
      };
      expect(all.issues.map((i) => i.id)).toEqual(['e2emgsj-aa1']);

      // In the browser: the workspace opens and a bead can be created.
      await page.goto('/');
      await expect(page.getByTestId('active-workspace')).toContainText('e2e-mgsjws', {
        timeout: 20_000,
      });
      await page.getByTestId('issue-title').fill(`lo-mgsj e2e ${Date.now()}`);
      await page.keyboard.press('Control+Enter');
      await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 30_000 });

      expect(readFileSync(join(dir, '.beads', '.gitignore'), 'utf-8')).toBe(gitignoreBefore);
      const status = git('status', '--porcelain', '--untracked-files=all')
        .split('\n')
        .filter(Boolean);
      expect(status.join('\n')).not.toContain('.beads/.gitignore');
      expect(status).toContain('?? SESSION_NOTES.md');
      const exclude = readFileSync(join(dir, '.git', 'info', 'exclude'), 'utf-8');
      expect(exclude).not.toContain('SESSION');
      expect(exclude).not.toContain('RECOVERY');
      // bd's local state stays out of git status (through the kept .beads/ exclude line).
      expect(status.join('\n')).not.toMatch(/embeddeddolt|backup\/|export-state/);
    } finally {
      await ensureLoupeWorkspace();
    }
  });
});
