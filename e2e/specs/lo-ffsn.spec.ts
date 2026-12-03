import { test, expect } from '../fixtures';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * lo-ffsn — on startup the server made the workspace containing its cwd the
 * active one (lo-imft) and persisted it. A dev server runs from server/, so
 * every `tsx watch` hot restart reset the user's chosen workspace to this repo
 * (the user's live app flipped another workspace → loupe on a server-file edit).
 *
 * The cwd override is now opt-in via LOUPE_OPEN_CWD=1 (set by `loupe start`
 * and the e2e servers). Each test boots a real server process from a temp
 * workspace dir, with a throwaway LOUPE_HOME whose persisted active workspace
 * is this repo, and reads which workspace it came up on.
 *
 * API-level (request fixture) — no UI surface. Everything it creates lives in
 * temp dirs removed in afterAll; the spawned servers are killed in finally.
 */
const REPO_ROOT = join(__dirname, '..', '..');
const SERVER_ENTRY = join(REPO_ROOT, 'server', 'src', 'index.ts');
const TSX = join(REPO_ROOT, 'node_modules', '.bin', 'tsx');

const tempDirs: string[] = [];

function makeTemp(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

/** A dir the server will detect as a beads workspace (empty .beads, no Dolt). */
function makeCwdWorkspace(): string {
  const ws = makeTemp('loupe-ffsn-ws-');
  mkdirSync(join(ws, '.beads'));
  return ws;
}

/** LOUPE_HOME whose persisted active workspace is this repo. */
function makeLoupeHome(): string {
  const home = makeTemp('loupe-ffsn-home-');
  writeFileSync(join(home, 'active-workspace.json'), JSON.stringify({ path: REPO_ROOT }) + '\n');
  return home;
}

function startServer(opts: {
  cwd: string;
  home: string;
  port: number;
  openCwd: boolean;
}): ChildProcess {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: String(opts.port),
    HOST: '127.0.0.1',
    LOUPE_HOME: opts.home,
  };
  delete env.LOUPE_OPEN_CWD;
  if (opts.openCwd) env.LOUPE_OPEN_CWD = '1';
  return spawn(TSX, [SERVER_ENTRY], { cwd: opts.cwd, env, stdio: 'ignore' });
}

function persistedActive(home: string): string {
  return (
    JSON.parse(readFileSync(join(home, 'active-workspace.json'), 'utf-8')) as { path: string }
  ).path;
}

test.describe('Server restarts keep the chosen workspace [lo-ffsn]', () => {
  test.describe.configure({ mode: 'serial' });

  test.afterAll(() => {
    for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
  });

  test('without LOUPE_OPEN_CWD (dev restart), the persisted workspace is kept', async ({
    request,
  }) => {
    const cwd = makeCwdWorkspace();
    const home = makeLoupeHome();
    const port = 3041;
    const server = startServer({ cwd, home, port, openCwd: false });
    try {
      let body: { workspace?: string } = {};
      await expect
        .poll(
          async () => {
            const res = await request.get(`http://127.0.0.1:${port}/health`).catch(() => null);
            if (!res?.ok()) return null;
            body = (await res.json()) as { workspace?: string };
            return body.workspace ?? null;
          },
          { timeout: 30000 },
        )
        .not.toBeNull();
      expect(body.workspace).toBe(REPO_ROOT);
      expect(persistedActive(home)).toBe(REPO_ROOT);
    } finally {
      server.kill('SIGTERM');
    }
  });

  test('with LOUPE_OPEN_CWD=1 (`loupe start` from a project), the cwd workspace opens', async ({
    request,
  }) => {
    const cwd = makeCwdWorkspace();
    const home = makeLoupeHome();
    const port = 3042;
    const server = startServer({ cwd, home, port, openCwd: true });
    try {
      let body: { workspace?: string } = {};
      await expect
        .poll(
          async () => {
            const res = await request.get(`http://127.0.0.1:${port}/health`).catch(() => null);
            if (!res?.ok()) return null;
            body = (await res.json()) as { workspace?: string };
            return body.workspace ?? null;
          },
          { timeout: 30000 },
        )
        .not.toBeNull();
      expect(body.workspace).toBe(cwd);
      expect(persistedActive(home)).toBe(cwd);
    } finally {
      server.kill('SIGTERM');
    }
  });
});
