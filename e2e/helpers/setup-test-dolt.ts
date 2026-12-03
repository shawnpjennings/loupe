import { existsSync, readFileSync, readdirSync, readlinkSync, rmSync } from 'node:fs';
import { TEST_WORKSPACE_PARENT } from './test-workspace';

/**
 * lo-1y66 — the setup-wizard spec creates a throwaway workspace here and the
 * server starts a `dolt sql-server` for it (dolt-manager startDoltServer:
 * `dolt sql-server --host 127.0.0.1 --port 33xx`, cwd <dir>/.beads/dolt,
 * detached). Nothing stopped it:
 *  - the spec had no teardown for it, only a pre-run `pkill -f "dolt.*<dir>"`,
 *    which never matches — the path is the process's cwd, not in its argv;
 *  - the test server is torn down with SIGKILL (kill-ports.sh: fuser -k /
 *    kill -9), so its SIGTERM handler (stopAllDoltServers) never runs, and the
 *    detached dolt is in its own process group anyway.
 * So every run leaked one server. Processes are matched by cwd and only ever
 * under SETUP_TEST_DIR — Loupe's real server (cwd ~/projects/loupe/.beads/dolt)
 * can never match.
 */
export const SETUP_TEST_DIR = '/tmp/loupe-e2e-setup-test';
/** Root for throwaway second workspaces (lo-12tt, see helpers/alt-workspace.ts). */
export const ALT_WS_ROOT = '/tmp/loupe-e2e-alt';
/** The only trees whose Dolt servers these helpers may stop. */
// lo-od5g: the suite's own workspace (helpers/test-workspace.ts) is ours too.
export const OWNED_ROOTS = [SETUP_TEST_DIR, ALT_WS_ROOT, TEST_WORKSPACE_PARENT];

export interface DoltProc {
  pid: number;
  cwd: string;
  args: string;
}

/** Every running `dolt sql-server`, with its cwd (" (deleted)" suffix stripped). */
export function listDoltSqlServers(): DoltProc[] {
  const procs: DoltProc[] = [];
  for (const entry of readdirSync('/proc')) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const argv = readFileSync(`/proc/${entry}/cmdline`, 'utf-8').split('\0').filter(Boolean);
      if (argv.length < 2 || !/(^|\/)dolt$/.test(argv[0]) || argv[1] !== 'sql-server') continue;
      const cwd = readlinkSync(`/proc/${entry}/cwd`).replace(/ \(deleted\)$/, '');
      procs.push({ pid: Number(entry), cwd, args: argv.join(' ') });
    } catch {
      /* process exited, or not ours to read */
    }
  }
  return procs;
}

function isUnder(path: string, dir: string): boolean {
  return path === dir || path.startsWith(`${dir}/`);
}

/** `dolt sql-server` processes whose cwd is inside `dir`. */
export function doltServersUnder(dir: string = SETUP_TEST_DIR): DoltProc[] {
  return listDoltSqlServers().filter((p) => isUnder(p.cwd, dir));
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Stop every dolt sql-server whose cwd is inside `dir` (SIGTERM, then SIGKILL
 * after 5s). Refuses any dir outside SETUP_TEST_DIR. Returns the pids stopped.
 */
export async function stopDoltServersUnder(dir: string = SETUP_TEST_DIR): Promise<number[]> {
  // Any test stack's own workspace folder counts too (lo-od5g: a nested stack on
  // another port builds /tmp/loupe-e2e-main-<port>).
  if (
    !OWNED_ROOTS.some((root) => isUnder(dir, root)) &&
    !/^\/tmp\/loupe-e2e-main-\d+(\/|$)/.test(dir)
  ) {
    throw new Error(
      `stopDoltServersUnder: refusing ${dir} (only ${OWNED_ROOTS.join(', ')} are ours)`,
    );
  }
  const targets = doltServersUnder(dir).map((p) => p.pid);
  for (const pid of targets) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      /* already gone */
    }
  }
  const deadline = Date.now() + 5000;
  while (targets.some(alive) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 100));
  }
  for (const pid of targets.filter(alive)) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      /* already gone */
    }
  }
  return targets;
}

/**
 * Full teardown for the setup-wizard workspace: stop its Dolt server(s), then
 * remove the directory. Safe to call when nothing is there.
 */
export async function teardownSetupTestWorkspace(dir: string = SETUP_TEST_DIR): Promise<number[]> {
  const stopped = await stopDoltServersUnder(dir);
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  return stopped;
}
