import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { ensureLoupeWorkspace } from './ensure-loupe-workspace';
import { ALT_WS_ROOT, stopDoltServersUnder } from './setup-test-dolt';

/**
 * lo-12tt — a throwaway second BEADS workspace for specs that need one.
 *
 * Specs used to switch to (or move beads into) a real sibling workspace,
 * which only exists on a machine that has that other project. The e2e server's
 * workspace list is a copy of the user's ~/.loupe (lo-zy1r), so the result
 * depended on the machine. This creates its own server-mode workspace under
 * /tmp, seeds it, registers it with the e2e server, and tears it all down.
 *
 * The name avoids "loupe" so `getByRole('button', { name: 'loupe' })` never
 * matches it.
 */
export const ALT_WS_NAME = 'e2e-altws';
export const ALT_WS_PREFIX = 'e2ealt';

/**
 * Each setup gets its own path (<root>/<timestamp>/e2e-altws; same display
 * name). The server caches issue lists by workspace path, so reusing one path
 * would serve a previous spec's snapshot for a fresh workspace.
 */
let currentPath = '';
export function altWsPath(): string {
  if (!currentPath) throw new Error('altWsPath: call setupAltWorkspace() first');
  return currentPath;
}

const API = `http://127.0.0.1:${Number(process.env.PORT || 3013)}`;
const execFileAsync = promisify(execFile);

async function post(path: string, body: unknown, method = 'POST'): Promise<Response> {
  return fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(90_000),
  });
}

/**
 * Create the alt workspace (fresh each call) with `bd init --server` (sets the
 * prefix, starts a dolt sql-server from inside the temp dir), seed one bead
 * with `bd create`, and register it with the e2e server by switching to it and
 * back to loupe. Returns the seeded bead's id.
 *
 * `bd init` is run directly rather than through POST /api/workspace/setup
 * because the setup wizard currently skips `bd init` on bd 1.0.3 and leaves
 * the workspace without a prefix (lo-1p6v).
 *
 * With `stopDolt`, the workspace's Dolt server is stopped at the end, so a
 * later switch to it has to start Dolt again (34-multi-workspace-dolt).
 * With `bulk`, that many extra beads are imported BEFORE the workspace is
 * registered: registering warms the server's issue cache, which then serves
 * that snapshot for up to 30 s (stale-while-revalidate, issues-cache.ts).
 */
export async function setupAltWorkspace(
  opts: { stopDolt?: boolean; bulk?: { count: number; descChars: number } } = {},
): Promise<{ seededId: string }> {
  await teardownAltWorkspace();
  currentPath = join(ALT_WS_ROOT, String(Date.now()), ALT_WS_NAME);
  mkdirSync(currentPath, { recursive: true });

  await execFileAsync('bd', ['init', '--prefix', ALT_WS_PREFIX, '--server', '--quiet'], {
    cwd: altWsPath(),
    timeout: 90_000,
  });
  const { stdout } = await execFileAsync(
    'bd',
    ['create', 'e2e alt workspace seed bead', '--type', 'task', '--priority', '4', '--json'],
    { cwd: altWsPath(), timeout: 60_000 },
  );
  const seededId = (JSON.parse(stdout) as { id?: string }).id;
  if (!seededId?.startsWith(`${ALT_WS_PREFIX}-`)) {
    throw new Error(`setupAltWorkspace: seed bead failed: ${stdout}`);
  }

  if (opts.bulk) await bulkSeedAltWorkspace(opts.bulk.count, opts.bulk.descChars);

  // Register it with the e2e server (switch registers), then go back to loupe.
  const sw = await post('/api/workspace/switch', { path: altWsPath() });
  await ensureLoupeWorkspace();
  if (!sw.ok) {
    throw new Error(`setupAltWorkspace: switch failed: ${sw.status} ${await sw.text()}`);
  }

  if (opts.stopDolt) await stopDoltServersUnder(ALT_WS_ROOT);
  return { seededId };
}

/**
 * Bulk-load `count` beads with `descChars`-long descriptions into the alt
 * workspace via `bd import` (one bd call, not one per bead). Used to make a
 * workspace whose `bd list --json` is larger than a given size (lo-d9q7).
 */
export async function bulkSeedAltWorkspace(count: number, descChars: number): Promise<void> {
  const line = 'lo-d9q7 bulk description text for a large-workspace canary. ';
  const description = line.repeat(Math.ceil(descChars / line.length)).slice(0, descChars);
  const jsonl = Array.from({ length: count }, (_, i) =>
    JSON.stringify({
      title: `e2e alt bulk bead ${i}`,
      description,
      issue_type: 'task',
      priority: 4,
    }),
  ).join('\n');
  const file = join(ALT_WS_ROOT, 'bulk-seed.jsonl');
  writeFileSync(file, `${jsonl}\n`);
  await execFileAsync('bd', ['import', file], { cwd: altWsPath(), timeout: 120_000 });
}

/** `bd list --json --all` output size in bytes for the alt workspace. */
export async function altWorkspaceListBytes(): Promise<number> {
  const { stdout } = await execFileAsync('bd', ['list', '--json', '--all', '--limit', '0'], {
    cwd: altWsPath(),
    timeout: 60_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  return Buffer.byteLength(stdout);
}

/**
 * Put the server back on loupe, unregister every workspace under the alt root
 * (including ones a crashed run left), stop their Dolt servers and delete them.
 * Safe to call when nothing is there.
 */
export async function teardownAltWorkspace(): Promise<void> {
  await ensureLoupeWorkspace().catch(() => undefined);
  const list = (await (await fetch(`${API}/api/workspace/list`)).json().catch(() => ({}))) as {
    workspaces?: { path: string }[];
  };
  for (const w of list.workspaces ?? []) {
    if (w.path.startsWith(`${ALT_WS_ROOT}/`)) {
      await post('/api/workspace/remove', { path: w.path }, 'DELETE').catch(() => undefined);
    }
  }
  await stopDoltServersUnder(ALT_WS_ROOT);
  if (existsSync(ALT_WS_ROOT)) rmSync(ALT_WS_ROOT, { recursive: true, force: true });
}
