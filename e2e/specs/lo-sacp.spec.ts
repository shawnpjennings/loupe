import { test, expect } from '../fixtures';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { teardownAltWorkspace } from '../helpers/alt-workspace';
import { ensureLoupeWorkspace } from '../helpers/ensure-loupe-workspace';
import { ALT_WS_ROOT } from '../helpers/setup-test-dolt';
import { drawOnKonvaStage } from '../helpers/draw-on-canvas';

/**
 * lo-sacp — using Loupe wrote into the target repo. The stranger test found,
 * after one bead with a screenshot: .beads/issues.jsonl STAGED (bd's
 * export.git-add), .beads/embeddeddolt/, backup/, export-state.json untracked
 * (the clone's .beads/.gitignore predates bd 1.0.3), and two screenshots per
 * bead (the Detail form's Upload saved the raw file at upload time, Create saved
 * the annotated one).
 *
 * This builds a clone of this repo's .beads setup (its tracked .gitignore and
 * config.yaml, a one-bead seed), opens it, uploads a screenshot through the
 * Detail form, annotates it and creates the bead. git status must then show only
 * what the README's "What using Loupe changes in your project" says.
 */
const API = `http://127.0.0.1:${Number(process.env.PORT || 3013)}`;
const REPO_ROOT = join(__dirname, '..', '..');
const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');

test.describe('Using Loupe leaves only the expected changes in the project [lo-sacp]', () => {
  test.describe.configure({ timeout: 180_000 });

  test.afterAll(async () => {
    await ensureLoupeWorkspace().catch(() => undefined);
    await teardownAltWorkspace();
  });

  test('form upload + annotate + create: one screenshot, jsonl modified not staged, no bd local state', async ({
    page,
  }) => {
    const dir = join(ALT_WS_ROOT, `sacp-${Date.now()}`, 'e2e-sacpws');
    mkdirSync(join(dir, '.beads'), { recursive: true });
    copyFileSync(join(REPO_ROOT, '.beads', '.gitignore'), join(dir, '.beads', '.gitignore'));
    writeFileSync(join(dir, '.beads', 'config.yaml'), '# demo seed\n');
    const now = new Date().toISOString();
    writeFileSync(
      join(dir, '.beads', 'issues.jsonl'),
      `${JSON.stringify({ id: 'e2esacp-aa1', title: 'Demo', status: 'open', priority: 2, issue_type: 'task', created_at: now, updated_at: now })}\n`,
    );
    writeFileSync(join(dir, 'README.md'), '# demo\n');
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

      await page.goto('/');
      await expect(page.getByTestId('active-workspace')).toContainText('e2e-sacpws', {
        timeout: 20_000,
      });

      // Upload through the Detail form's button: the image goes onto the canvas,
      // nothing is written yet.
      await page.getByTestId('upload-screenshot-input').setInputFiles(FIXTURE);
      await expect(page.getByTestId('capture-canvas')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId('pending-canvas-screenshot')).toBeVisible();
      const shotsDir = join(dir, 'docs', 'ticket_images');
      const pngsNow = () => {
        try {
          return readdirSync(shotsDir).filter((f) => f.endsWith('.png'));
        } catch {
          return [];
        }
      };
      expect(pngsNow()).toEqual([]);

      await page.getByTestId('tool-rect').click();
      await drawOnKonvaStage(page, { x: 0.4, y: 0.2 }, { x: 0.7, y: 0.55 });

      await page.getByTestId('issue-title').fill(`lo-sacp e2e ${Date.now()}`);
      const form = page.getByTestId('issue-form');
      await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      await page.getByTestId('create-bead').click();
      await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 30_000 });
      const beadId = ((await page.getByTestId('created-bead-id').textContent()) ?? '').trim();
      expect(beadId).toMatch(/^e2esacp-/);

      // Exactly one screenshot file, and it is the one the bead links to.
      const pngs = pngsNow();
      expect(pngs).toHaveLength(1);
      const desc = JSON.parse(
        execFileSync('bd', ['show', beadId, '--json'], { cwd: dir, encoding: 'utf-8' }),
      ) as { description?: string } | { description?: string }[];
      const description = (Array.isArray(desc) ? desc[0] : desc).description ?? '';
      expect(description).toContain(pngs[0]);

      // bd exports issues.jsonl after the write; wait for it to carry the new bead.
      await expect
        .poll(() => readFileSync(join(dir, '.beads', 'issues.jsonl'), 'utf-8').includes(beadId), {
          timeout: 90_000,
        })
        .toBe(true);

      // git status: nothing staged; only the jsonl export and the screenshot dir.
      const status = git('status', '--porcelain', '--untracked-files=all')
        .split('\n')
        .filter(Boolean);
      const staged = status.filter((l) => l[0] !== ' ' && l[0] !== '?');
      expect(staged, status.join('\n')).toEqual([]);
      const allowed = [' M .beads/issues.jsonl', `?? docs/ticket_images/${pngs[0]}`];
      for (const line of status) expect(allowed, status.join('\n')).toContain(line);
      expect(status).toContain(' M .beads/issues.jsonl');
      // No commit was made.
      expect(git('rev-list', '--count', 'HEAD').trim()).toBe('1');
    } finally {
      await ensureLoupeWorkspace();
    }
  });
});
