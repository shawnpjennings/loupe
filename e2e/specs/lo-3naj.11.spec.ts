import { test, expect } from '../fixtures';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { pasteImageFromFile } from '../helpers/paste-image';
import { drawOnKonvaStage } from '../helpers/draw-on-canvas';
import {
  bdDeleteByExactTitles,
  bdDeleteTestBead,
  bdShowJson,
  unlinkBeadScreenshots,
} from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-3naj.11 — the agent docs promised an `agent-ready` label Loupe stopped adding, so an agent
 * following them found nothing (stranger run 3, 2026-12-03). This files a bead the way a user
 * does (paste, annotate, Ctrl+Enter) and checks what docs/AGENT_CONSUMERS.md and the README now
 * promise: the documented filter finds it, `has-screenshot` is the only label Loupe adds, the
 * image is docs/ticket_images/bead-<UTC YYYY-MM-DD-HH-MM-SS>.png, the AC is in the structured
 * field, and `bd show --json` has a numeric priority and `issue_type`.
 */
const exec = promisify(execFile);
const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');
const REPO_ROOT = join(__dirname, '..', '..');
const createdIds: string[] = [];
const createdTitles: string[] = [];

test.describe('Agent docs match the beads Loupe makes [lo-3naj.11]', () => {
  test.afterAll(async () => {
    for (const id of createdIds) {
      await unlinkBeadScreenshots(id, TEST_WORKSPACE);
      await bdDeleteTestBead(id, TEST_WORKSPACE);
    }
    await bdDeleteByExactTitles(createdTitles, TEST_WORKSPACE);
  });

  test('the documented filter finds a bead just filed with a screenshot', async ({ page }) => {
    const consumers = readFileSync(join(REPO_ROOT, 'docs', 'AGENT_CONSUMERS.md'), 'utf-8');
    const readme = readFileSync(join(REPO_ROOT, 'README.md'), 'utf-8');
    for (const doc of [consumers, readme]) {
      expect(doc).toContain('bd list --label has-screenshot --status open --json');
      expect(doc).not.toMatch(/--label agent-ready/);
    }

    await page.goto('/');
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();
    await page.getByTestId('tool-arrow').click();
    await drawOnKonvaStage(page, { x: 0.3, y: 0.3 }, { x: 0.6, y: 0.6 });

    const title = `lo-3naj.11 agent docs ${Date.now()}`;
    createdTitles.push(title);
    await page.getByTestId('issue-title').fill(title);
    await page.getByTestId('issue-title').press('Control+Enter');
    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 20_000 });
    const id = ((await page.getByTestId('created-bead-id').textContent()) || '').trim();
    expect(id).toMatch(/^lo-\w+$/);
    createdIds.push(id);

    // The filter the docs give an agent.
    const { stdout } = await exec(
      'bd',
      ['list', '--label', 'has-screenshot', '--status', 'open', '--limit', '0', '--json'],
      { cwd: TEST_WORKSPACE, timeout: 20_000 },
    );
    const found = (JSON.parse(stdout) as Array<{ id: string }>).map((r) => r.id);
    expect(found).toContain(id);

    const bead = await bdShowJson(id, TEST_WORKSPACE);
    expect(bead.labels).toEqual(['has-screenshot']);
    expect(typeof bead.priority).toBe('number');
    expect(bead.issue_type).toBe('bug');
    expect(String(bead.description)).toMatch(
      /docs\/ticket_images\/bead-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}(-\d+)?\.png/,
    );
    expect(String(bead.acceptance_criteria)).toContain('- [ ] CODE PASS');
    expect(String(bead.acceptance_criteria)).toContain('- [ ] BROWSER PASS');
  });
});
