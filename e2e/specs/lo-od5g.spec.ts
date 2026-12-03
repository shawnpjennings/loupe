import { test, expect } from '../fixtures';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { TEST_WORKSPACE } from '../helpers/test-workspace';
import { REPO_ROOT, trackerBdSpawn } from '../helpers/tracker-bd';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { pasteColoredImage } from '../helpers/paste-image';
import { resetShellStorage } from '../helpers/reset-shell-storage';

/**
 * lo-od5g — the e2e suite ran against the repo's own `.beads/`: every run created and
 * deleted test beads in the project's real tracker, and in the public repo (whose
 * `.beads/` is the STILL HERE seed) the `lo-` specs would fail for anyone running them.
 * Test stacks now build and open their own workspace (helpers/test-workspace.ts), and
 * BEADS_DIR is stripped from the harness. This checks a test server starts there, a
 * bead created through the UI (with a screenshot) lands there, and the repo's tracker
 * and docs/ticket_images never see it.
 */
const createdIds: string[] = [];

function listing(dir: string): string[] {
  return existsSync(dir) ? readdirSync(dir).sort() : [];
}

test.describe("The e2e suite uses its own workspace, never the repo's .beads [lo-od5g]", () => {
  test.afterAll(async () => {
    for (const id of createdIds) await bdDeleteTestBead(id, TEST_WORKSPACE).catch(() => undefined);
  });

  test('the test server runs on the throwaway lo workspace, with BEADS_DIR out of the way', async ({
    request,
  }) => {
    expect(TEST_WORKSPACE).toMatch(/^\/tmp\/loupe-e2e-main-\d+\/loupe$/);
    const ws = await (await request.get('/api/workspace')).json();
    expect(ws.root).toBe(TEST_WORKSPACE);
    expect(process.env.BEADS_DIR).toBeUndefined();
    const prefix = execFileSync('bd', ['config', 'get', 'issue_prefix'], {
      cwd: TEST_WORKSPACE,
      encoding: 'utf-8',
    }).trim();
    expect(prefix).toBe('lo');
    // The repo itself is not in the test server's workspace list (same name, real tracker).
    const list = (await (await request.get('/api/workspace/list')).json()) as {
      workspaces: { path: string; name?: string }[];
    };
    expect(list.workspaces.map((w) => w.path)).not.toContain(REPO_ROOT);
    // Exactly one "loupe" (any other checkout of the repo is dropped from the copied list).
    const loupes = list.workspaces.filter((w) => (w.name ?? '').toLowerCase() === 'loupe');
    expect(loupes.map((w) => w.path)).toEqual([TEST_WORKSPACE]);
    expect(list.workspaces.map((w) => w.path)).toContain(TEST_WORKSPACE);
    // The workspace is a fresh git repo of its own, not inside this one.
    expect(existsSync(join(TEST_WORKSPACE, '.git'))).toBe(true);
    expect(TEST_WORKSPACE.startsWith(REPO_ROOT)).toBe(false);
  });

  test('a bead created in the UI, with a screenshot, lands in the test workspace only', async ({
    page,
  }) => {
    const repoShotsBefore = listing(join(REPO_ROOT, 'docs', 'ticket_images'));
    const repoBeadsBefore = readFileSync(join(REPO_ROOT, '.beads', '.gitignore'), 'utf-8');

    await resetShellStorage(page);
    await page.goto('/');
    await expect(page.getByTestId('active-workspace')).toContainText('loupe', { timeout: 20_000 });
    await pasteColoredImage(page, '#aa3355');
    const title = `lo-od5g isolation ${Date.now()}`;
    await page.getByTestId('issue-title').fill(title);
    await page.getByTestId('issue-title').press('ControlOrMeta+Enter');
    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 30_000 });
    const id = (await page.getByTestId('created-bead-id').textContent())?.trim() ?? '';
    expect(id).toMatch(/^lo-[a-z0-9]+$/);
    createdIds.push(id);

    // In the test workspace, with its screenshot there.
    const shown = JSON.parse(
      execFileSync('bd', ['show', id, '--json'], { cwd: TEST_WORKSPACE, encoding: 'utf-8' }),
    ) as { title: string; description: string }[];
    expect(shown[0].title).toBe(title);
    const shot = shown[0].description.match(/docs\/ticket_images\/(bead-[^)\s]+\.png)/)?.[1];
    expect(shot).toBeTruthy();
    expect(existsSync(join(TEST_WORKSPACE, 'docs', 'ticket_images', shot!))).toBe(true);

    // Not in the project's real tracker, and nothing new in the repo's images.
    // (Both use the lo prefix, so a short id can exist there by chance: compare titles.)
    const inTracker = trackerBdSpawn(['show', id, '--json']);
    if (inTracker.status === 0) expect(inTracker.stdout).not.toContain(title);
    expect(listing(join(REPO_ROOT, 'docs', 'ticket_images'))).toEqual(repoShotsBefore);
    expect(readFileSync(join(REPO_ROOT, '.beads', '.gitignore'), 'utf-8')).toBe(repoBeadsBefore);
  });
});
