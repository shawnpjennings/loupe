import { test, expect } from '../fixtures';
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { openWorkspaceMenu } from '../helpers/open-workspace-list';
import { ALT_WS_ROOT, stopDoltServersUnder } from '../helpers/setup-test-dolt';

/**
 * lo-zu9f — the Setup wizard on a machine where Dolt has no user.name/user.email
 * (a fresh Dolt install) said "Setup failed at dolt init", even on a workspace
 * that worked. Now: a folder bd already set up (embedded) reports "already set
 * up"; a new folder whose git repo has an identity gets that identity for its
 * Dolt database only; with no identity anywhere the wizard names the exact
 * commands and leaves the folder as it was.
 *
 * Dolt's global config can't be emptied for the shared e2e server, so this spec
 * runs its OWN API + Vite on 3016/5194 with DOLT_ROOT_PATH and GIT_CONFIG_GLOBAL
 * pointing at empty temp config, LOUPE_HOME in temp, and its startup workspace
 * pre-set to a temp seed (without that file the server would open this repo).
 */
const REPO_ROOT = join(__dirname, '..', '..');
const ROOT = join(ALT_WS_ROOT, `zu9f-${Date.now()}`);
const API_PORT = 3016;
const CLIENT_PORT = 5194;
const CLIENT = `http://127.0.0.1:${CLIENT_PORT}`;
const SEED = join(ROOT, 'zu9f-seed');
const NEW_WITH_GIT = join(ROOT, 'zu9f-newgit');
const NEW_NO_ID = join(ROOT, 'zu9f-noid');

const procs: ChildProcess[] = [];

function startProc(cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): void {
  const p = spawn(cmd, args, { cwd, env, detached: true, stdio: 'ignore' });
  procs.push(p);
}

async function waitForUrl(url: string, ms: number): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`timed out waiting for ${url}`);
}

async function runSetup(page: Page, dir: string, prefix: string) {
  await page.goto(CLIENT);
  await openWorkspaceMenu(page);
  await page.getByTestId('setup-toggle').click();
  await page.getByTestId('setup-path-input').fill(dir);
  await page.getByTestId('setup-prefix-input').fill(prefix);
  const resp = page.waitForResponse((r) => r.url().includes('/api/workspace/setup'), {
    timeout: 120_000,
  });
  await page.getByTestId('setup-run-btn').click();
  return (await (await resp).json()) as { success: boolean; message: string };
}

test.describe('Setup wizard with no Dolt identity [lo-zu9f]', () => {
  test.describe.configure({ mode: 'serial', timeout: 240_000 });

  test.beforeAll(async () => {
    test.setTimeout(120_000);
    const loupeHome = join(ROOT, 'loupe-home');
    const doltRoot = join(ROOT, 'dolt-root');
    const gitGlobal = join(ROOT, 'gitconfig-empty');
    for (const d of [loupeHome, doltRoot, SEED, NEW_WITH_GIT, NEW_NO_ID]) {
      mkdirSync(d, { recursive: true });
    }
    writeFileSync(gitGlobal, '');

    // Startup workspace: a one-bead seed (Loupe's first-run init makes it embedded).
    mkdirSync(join(SEED, '.beads'), { recursive: true });
    const now = new Date().toISOString();
    writeFileSync(
      join(SEED, '.beads', 'issues.jsonl'),
      `${JSON.stringify({ id: 'zu9fseed-aa1', title: 'Seed', status: 'open', priority: 2, issue_type: 'task', created_at: now, updated_at: now })}\n`,
    );
    writeFileSync(join(loupeHome, 'active-workspace.json'), JSON.stringify({ path: SEED }));

    // A new project whose own git repo has an identity (nothing global).
    execFileSync('git', ['init', '-q'], { cwd: NEW_WITH_GIT });
    execFileSync('git', ['config', 'user.name', 'Zu Nine'], { cwd: NEW_WITH_GIT });
    execFileSync('git', ['config', 'user.email', 'zu9f@example.invalid'], { cwd: NEW_WITH_GIT });
    writeFileSync(join(NEW_WITH_GIT, 'README.md'), '# new project\n');

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PORT: String(API_PORT),
      VITE_API_PORT: String(API_PORT),
      LOUPE_CLIENT_PORT: String(CLIENT_PORT),
      LOUPE_HOME: loupeHome,
      LOUPE_HOST: '',
      LOUPE_OPEN_CWD: '',
      DOLT_ROOT_PATH: doltRoot,
      GIT_CONFIG_GLOBAL: gitGlobal,
      GIT_CONFIG_NOSYSTEM: '1',
    };
    // Plain tsx (no watch): edits elsewhere never restart this server.
    startProc(
      join(REPO_ROOT, 'node_modules', '.bin', 'tsx'),
      ['src/index.ts'],
      join(REPO_ROOT, 'server'),
      env,
    );
    startProc(
      join(REPO_ROOT, 'node_modules', '.bin', 'vite'),
      ['--port', String(CLIENT_PORT), '--strictPort'],
      join(REPO_ROOT, 'client'),
      env,
    );
    await waitForUrl(`http://127.0.0.1:${API_PORT}/health`, 60_000);
    await waitForUrl(CLIENT, 60_000);
  });

  test.afterAll(async () => {
    // Stop both process groups and wait for them to exit: a server still
    // shutting down can write Dolt config into ROOT after it is removed.
    await Promise.all(
      procs.map(
        (p) =>
          new Promise<void>((resolve) => {
            if (p.exitCode !== null || p.signalCode !== null) return resolve();
            const timer = setTimeout(() => {
              try {
                if (p.pid) process.kill(-p.pid, 'SIGKILL');
              } catch {
                /* already gone */
              }
              resolve();
            }, 10_000);
            p.once('exit', () => {
              clearTimeout(timer);
              resolve();
            });
            try {
              if (p.pid) process.kill(-p.pid, 'SIGTERM');
            } catch {
              clearTimeout(timer);
              resolve();
            }
          }),
      ),
    );
    // Anything left in those groups (a bd child mid-command) goes too: bd's
    // embedded Dolt writes its global config under DOLT_ROOT_PATH.
    for (const p of procs) {
      try {
        if (p.pid) process.kill(-p.pid, 'SIGKILL');
      } catch {
        /* group already empty */
      }
    }
    await stopDoltServersUnder(ROOT);
    rmSync(ROOT, { recursive: true, force: true });
  });

  test('the scoped server really has no Dolt identity', () => {
    const out = execFileSync('dolt', ['config', '--global', '--list'], {
      env: { ...process.env, DOLT_ROOT_PATH: join(ROOT, 'dolt-root') },
      encoding: 'utf-8',
    });
    expect(out).not.toMatch(/user\.(name|email)/);
  });

  test('Setup on a workspace bd already set up says so, not "failed"', async ({ page }) => {
    // The seed is opened at startup; wait for its first-run init to finish.
    await expect
      .poll(() => existsSync(join(SEED, '.beads', 'embeddeddolt')), { timeout: 60_000 })
      .toBe(true);
    const body = await runSetup(page, SEED, 'zu9fseed-');
    expect(body.success).toBe(true);
    const result = page.getByTestId('setup-result');
    await expect(result).toContainText(/already set up/i);
    await expect(result).not.toContainText('failed');
  });

  test('new project with a git identity: ready, and New Bead works there', async ({ page }) => {
    const body = await runSetup(page, NEW_WITH_GIT, 'zu9fnew-');
    expect(body.success, body.message).toBe(true);
    await expect(page.getByTestId('setup-result')).toContainText('Workspace ready!', {
      timeout: 60_000,
    });
    await expect(page.getByTestId('setup-step-message-init_dolt')).toContainText(
      'zu9f@example.invalid',
    );

    // The wizard switched to the new workspace; create a bead in it.
    await page.goto(CLIENT);
    await expect(page.getByTestId('active-workspace')).toContainText('zu9f-newgit', {
      timeout: 20_000,
    });
    const title = `lo-zu9f bead ${Date.now()}`;
    await page.getByTestId('issue-title').fill(title);
    await page.keyboard.press('Control+Enter');
    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 30_000 });
    const id = ((await page.getByTestId('created-bead-id').textContent()) ?? '').trim();
    expect(id).toMatch(/^zu9fnew-/);
  });

  test('no identity anywhere: clear message with the exact commands; folder left as it was', async ({
    page,
  }) => {
    const body = await runSetup(page, NEW_NO_ID, 'zu9fno-');
    expect(body.success).toBe(false);
    await expect(page.getByTestId('setup-result')).toContainText('Setup failed');
    const msg = page.getByTestId('setup-step-message-init_dolt');
    await expect(msg).toContainText('dolt config --global --add user.name "Your Name"');
    await expect(msg).toContainText('dolt config --global --add user.email "you@example.com"');
    expect(existsSync(join(NEW_NO_ID, '.beads'))).toBe(false);
  });
});
