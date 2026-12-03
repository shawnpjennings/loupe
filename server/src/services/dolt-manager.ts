import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';
import {
  copyFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createConnection } from 'node:net';
import { findBdBinary, invalidateBdHealth } from './bd-cli.js';
import { trackSeedInit } from './seed-init-state.js';
import {
  restoreAfterAutomaticInit,
  snapshotBeforeAutomaticInit,
} from './automatic-init-restore.js';
import {
  classifyPrefixRead,
  BD_INIT_AUTOMATIC,
  hasBeadsDatabase,
  isSeedOnlyWorkspace,
  seedIssuePrefix,
  shouldAutoInitBeads,
  type PrefixRead,
} from './beads-init-guard.js';

const execFileAsync = promisify(execFile);

export interface DoltStatus {
  initialized: boolean;
  running: boolean;
  port: number | null;
  pid: number | null;
  doltDir: string;
}

export interface DoltStartResult {
  success: boolean;
  port: number;
  pid: number;
  message: string;
}

/** Range of ports to try when auto-detecting an available one */
const PORT_RANGE_START = 3307;
const PORT_RANGE_END = 3320;

/** Track managed Dolt processes by workspace root */
const managedProcesses = new Map<string, { process: ChildProcess; port: number }>();

/**
 * Check if a Dolt database has been initialized in the given directory.
 * An initialized Dolt dir has a `.dolt` subdirectory.
 */
export function isDoltInitialized(doltDir: string): boolean {
  if (!existsSync(doltDir)) return false;
  const dotDolt = join(doltDir, '.dolt');
  return existsSync(dotDolt);
}

/**
 * Check if the dolt directory exists but is empty/uninitialized.
 */
export function isDoltDirEmpty(doltDir: string): boolean {
  if (!existsSync(doltDir)) return false;
  try {
    const entries = readdirSync(doltDir);
    return entries.length === 0;
  } catch {
    return false;
  }
}

/**
 * Check if a TCP port is in use.
 */
export function isPortInUse(port: number, host: string = '127.0.0.1'): Promise<boolean> {
  return new Promise((resolve) => {
    const conn = createConnection({ port, host });
    conn.on('connect', () => {
      conn.destroy();
      resolve(true);
    });
    conn.on('error', () => {
      resolve(false);
    });
    // Timeout after 1s
    conn.setTimeout(1000, () => {
      conn.destroy();
      resolve(false);
    });
  });
}

/**
 * Find the first available port in our range.
 */
export async function findAvailablePort(host: string = '127.0.0.1'): Promise<number> {
  for (let port = PORT_RANGE_START; port <= PORT_RANGE_END; port++) {
    const inUse = await isPortInUse(port, host);
    if (!inUse) return port;
  }
  throw new Error(`No available ports in range ${PORT_RANGE_START}-${PORT_RANGE_END}`);
}

export interface DoltInitResult {
  /** Set when Dolt had no user.name/user.email and the project's git identity was used for this database (lo-zu9f). */
  identityFrom?: { name: string; email: string };
}

async function readConfig(cmd: string, args: string[], cwd: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync(cmd, args, { cwd, timeout: 10000 });
    return stdout.trim();
  } catch {
    return '';
  }
}

/** The plain-words reason a Dolt command failed, for the Setup wizard (lo-zu9f). */
export function explainDoltFailure(err: unknown): string {
  const e = err as { code?: unknown; message?: unknown; stderr?: unknown };
  if (e?.code === 'ENOENT') {
    return (
      'Dolt is not installed (no "dolt" command on PATH). Setup runs a Dolt server for this project: ' +
      'install Dolt (https://docs.dolthub.com/introduction/installation), then run Setup again.'
    );
  }
  const text = `${String(e?.stderr ?? '')}\n${String(e?.message ?? err)}`;
  if (/author identity unknown|empty ident name|user\.name|user\.email/i.test(text)) {
    return (
      'Dolt does not know who you are. Run: dolt config --global --add user.name "Your Name" ' +
      'and: dolt config --global --add user.email "you@example.com", then run Setup again.'
    );
  }
  return `Failed to initialize Dolt database: ${String(e?.message ?? err)}`;
}

/**
 * Initialize a Dolt database in the given directory (`dolt init`).
 *
 * `dolt init` refuses to run without a Dolt user.name/user.email (a fresh
 * install has none; lo-zu9f). When Dolt has none and the project has a git
 * identity, that identity is used for this one database (`--name/--email` plus
 * `dolt config --local`); the user's global Dolt config is never written.
 * Otherwise the error names the exact commands to run.
 */
export async function initDolt(doltDir: string, projectDir?: string): Promise<DoltInitResult> {
  if (isDoltInitialized(doltDir)) {
    return {}; // Already initialized
  }

  // Ensure the directory exists
  const { mkdirSync } = await import('node:fs');
  mkdirSync(doltDir, { recursive: true });

  const result: DoltInitResult = {};
  const args = ['init'];
  const doltName = await readConfig('dolt', ['config', '--global', '--get', 'user.name'], doltDir);
  const doltEmail = await readConfig(
    'dolt',
    ['config', '--global', '--get', 'user.email'],
    doltDir,
  );
  if (!doltName || !doltEmail) {
    const gitCwd = projectDir ?? doltDir;
    const name = doltName || (await readConfig('git', ['config', 'user.name'], gitCwd));
    const email = doltEmail || (await readConfig('git', ['config', 'user.email'], gitCwd));
    if (name && email) {
      args.push('--name', name, '--email', email);
      result.identityFrom = { name, email };
    }
  }

  try {
    await execFileAsync('dolt', args, {
      cwd: doltDir,
      timeout: 15000,
    });
    if (result.identityFrom) {
      // Later commits (the sql-server, bd) read the database's own config.
      for (const [key, value] of [
        ['user.name', result.identityFrom.name],
        ['user.email', result.identityFrom.email],
      ]) {
        await execFileAsync('dolt', ['config', '--local', '--add', key, value], {
          cwd: doltDir,
          timeout: 10000,
        });
      }
    }
  } catch (err: unknown) {
    throw new Error(explainDoltFailure(err));
  }
  return result;
}

/**
 * Start a Dolt SQL server for the given database directory.
 * Returns the port and PID on success.
 */
export async function startDoltServer(
  doltDir: string,
  workspaceRoot: string,
  preferredPort?: number,
): Promise<DoltStartResult> {
  if (!isDoltInitialized(doltDir)) {
    throw new Error(`Dolt database not initialized at ${doltDir}. Run initDolt() first.`);
  }

  const host = '127.0.0.1';
  const port = preferredPort ?? (await findAvailablePort(host));

  // Check if already running on this port
  const alreadyRunning = await isPortInUse(port, host);
  if (alreadyRunning) {
    // If we're managing it, return the existing info
    const managed = managedProcesses.get(workspaceRoot);
    if (managed && managed.port === port) {
      return {
        success: true,
        port,
        pid: managed.process.pid ?? 0,
        message: 'Dolt server already running (managed)',
      };
    }
    // Someone else is using this port — find another
    const newPort = await findAvailablePort(host);
    return startDoltServer(doltDir, workspaceRoot, newPort);
  }

  // Update config.yaml with the correct port so `dolt sql` also works from the workspace
  const configPath = join(doltDir, 'config.yaml');
  if (existsSync(configPath)) {
    try {
      let yaml = readFileSync(configPath, 'utf-8');
      yaml = yaml.replace(/^(\s*port:\s*)\d+/m, `$1${port}`);
      writeFileSync(configPath, yaml, 'utf-8');
    } catch {
      // Best effort — config.yaml update is not critical
    }
  }

  // Spawn dolt sql-server as a detached background process.
  // CRITICAL: stdio must be 'ignore' — if piped but not consumed,
  // the pipe buffer fills (64KB) and Dolt blocks on write, becoming unresponsive.
  const child = spawn('dolt', ['sql-server', '--host', host, '--port', String(port)], {
    cwd: doltDir,
    stdio: ['ignore', 'ignore', 'ignore'],
    detached: true,
  });

  // Don't let the child keep Node alive
  child.unref();

  // Wait for the server to become responsive (up to 10s)
  const started = await waitForPort(port, host, 10000);
  if (!started) {
    child.kill();
    throw new Error(`Dolt server failed to start on port ${port} within 10 seconds`);
  }

  managedProcesses.set(workspaceRoot, { process: child, port });

  return {
    success: true,
    port,
    pid: child.pid ?? 0,
    message: `Dolt server started on ${host}:${port}`,
  };
}

/**
 * Wait for a port to become available (server ready).
 */
function waitForPort(port: number, host: string, timeoutMs: number): Promise<boolean> {
  const start = Date.now();
  return new Promise((resolve) => {
    const check = async () => {
      if (Date.now() - start > timeoutMs) {
        resolve(false);
        return;
      }
      const ready = await isPortInUse(port, host);
      if (ready) {
        resolve(true);
      } else {
        setTimeout(check, 500);
      }
    };
    check();
  });
}

/**
 * Stop a managed Dolt server for a workspace.
 */
export function stopDoltServer(workspaceRoot: string): boolean {
  const managed = managedProcesses.get(workspaceRoot);
  if (!managed) return false;

  try {
    managed.process.kill('SIGTERM');
  } catch {
    // Process may already be dead
  }
  managedProcesses.delete(workspaceRoot);
  return true;
}

/**
 * Stop all managed Dolt servers (for graceful shutdown).
 */
export function stopAllDoltServers(): void {
  for (const [root] of managedProcesses) {
    stopDoltServer(root);
  }
}

/**
 * Get the full status of a Dolt setup for a workspace.
 */
export async function getDoltStatus(beadsDir: string, workspaceRoot: string): Promise<DoltStatus> {
  const doltDir = join(beadsDir, 'dolt');
  const initialized = isDoltInitialized(doltDir);

  // Check managed process first
  const managed = managedProcesses.get(workspaceRoot);
  if (managed) {
    const running = await isPortInUse(managed.port, '127.0.0.1');
    return {
      initialized,
      running,
      port: running ? managed.port : null,
      pid: running ? (managed.process.pid ?? null) : null,
      doltDir,
    };
  }

  // Try common ports to see if there's an unmanaged Dolt server
  for (let port = PORT_RANGE_START; port <= PORT_RANGE_END; port++) {
    const inUse = await isPortInUse(port, '127.0.0.1');
    if (inUse) {
      return { initialized, running: true, port, pid: null, doltDir };
    }
  }

  return { initialized, running: false, port: null, pid: null, doltDir };
}

/**
 * Get the port for a managed workspace, or null if not managed.
 */
export function getManagedPort(workspaceRoot: string): number | null {
  const managed = managedProcesses.get(workspaceRoot);
  return managed?.port ?? null;
}

/**
 * Read the beads metadata.json for a workspace.
 */
function readBeadsMetadata(workspaceRoot: string): Record<string, unknown> {
  const metaPath = join(workspaceRoot, '.beads', 'metadata.json');
  if (!existsSync(metaPath)) return {};
  try {
    return JSON.parse(readFileSync(metaPath, 'utf-8')) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/**
 * Write updated fields to beads metadata.json (merge, not overwrite).
 */
function updateBeadsMetadata(workspaceRoot: string, updates: Record<string, unknown>): void {
  const metaPath = join(workspaceRoot, '.beads', 'metadata.json');
  const existing = readBeadsMetadata(workspaceRoot);
  const merged = { ...existing, ...updates };
  writeFileSync(metaPath, JSON.stringify(merged, null, 2) + '\n', 'utf-8');
}

export interface EnsureDoltResult {
  success: boolean;
  port: number | null;
  message: string;
  started: boolean; // true if we had to start a new server
}

/** Track in-flight ensure operations to prevent concurrent starts for the same workspace */
const ensureInFlight = new Map<string, Promise<EnsureDoltResult>>();

/** Track workspaces where bd init has been verified (avoid re-checking every poll) */
const initVerified = new Set<string>();

/**
 * Ensure a Dolt server is running for the given workspace.
 *
 * This is the key function that fixes multi-workspace support:
 * 1. Reads workspace metadata for preferred port
 * 2. Checks if Dolt is already running on that port (trusts metadata)
 * 3. If not, starts a new Dolt server (finding an available port)
 * 4. Updates metadata.json and bd config with the actual port
 *
 * Safe to call repeatedly — no-ops if already running correctly.
 * Serializes concurrent calls for the same workspace to prevent duplicate starts.
 */
export async function ensureDoltForWorkspace(workspaceRoot: string): Promise<EnsureDoltResult> {
  // Serialize: if there's already an in-flight ensure for this workspace, wait for it
  const existing = ensureInFlight.get(workspaceRoot);
  if (existing) return existing;

  const promise = doEnsureDolt(workspaceRoot);
  ensureInFlight.set(workspaceRoot, promise);
  try {
    return await promise;
  } finally {
    ensureInFlight.delete(workspaceRoot);
  }
}

/**
 * First run of a repo that ships its beads as `.beads/issues.jsonl` (lo-oy36):
 * there is no database yet. Plain `bd init` (never `--force`; never when any
 * database is on disk, lo-bk26), then an explicit `bd import` from a copy of
 * the jsonl. bd 1.0.3's own init does not reliably import it: depending on
 * timing its sync exported the still-empty database over the tracked file and
 * deleted it. So the import reads a copy, and the tracked file is put back
 * exactly as it was afterwards.
 */
async function initSeedWorkspaceIfNeeded(workspaceRoot: string): Promise<void> {
  if (!isSeedOnlyWorkspace(workspaceRoot)) return;
  const exec = promisify(execFile);
  const bin = findBdBinary();
  const jsonl = join(workspaceRoot, '.beads', 'issues.jsonl');
  const copy = join(tmpdir(), `loupe-seed-${process.pid}-${Date.now()}.jsonl`);
  const prefix = seedIssuePrefix(workspaceRoot);
  copyFileSync(jsonl, copy);
  // bd rewrites the repo's .gitignore files, edits .git/info/exclude and git-adds
  // what it touches; this init is automatic, so all of that is put back (lo-d21t, lo-mgsj).
  const snapshot = await snapshotBeforeAutomaticInit(workspaceRoot);
  try {
    await exec(
      bin,
      ['init', '--quiet', ...BD_INIT_AUTOMATIC, ...(prefix ? ['--prefix', prefix] : [])],
      {
        cwd: workspaceRoot,
        timeout: 60000,
      },
    );
    await exec(bin, ['import', copy], { cwd: workspaceRoot, timeout: 120000 });
    invalidateBdHealth(workspaceRoot);
    console.log(`[dolt-manager] Initialized beads from .beads/issues.jsonl in ${workspaceRoot}`);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[dolt-manager] Could not initialize seed beads in ${workspaceRoot}: ${msg}`);
  } finally {
    copyFileSync(copy, jsonl);
    rmSync(copy, { force: true });
    await restoreAfterAutomaticInit(snapshot);
  }
}

async function doEnsureDolt(workspaceRoot: string): Promise<EnsureDoltResult> {
  // Registered before the first await, so a health check started right after
  // (server start does both at once) waits for it instead of racing bd init.
  const seedInit = initSeedWorkspaceIfNeeded(workspaceRoot);
  trackSeedInit(workspaceRoot, seedInit);
  await seedInit;
  const beadsDir = join(workspaceRoot, '.beads');
  const doltDir = join(beadsDir, 'dolt');
  const embeddedDir = join(beadsDir, 'embeddeddolt');

  const meta = readBeadsMetadata(workspaceRoot);
  const hasDoltDir = isDoltInitialized(doltDir);
  const isEmbedded = meta.dolt_mode === 'embedded' || isDoltInitialized(embeddedDir);

  // bd 1.0.3+ embedded mode: bd CLI runs its own in-process Dolt engine.
  // No external server to start — bd handles all connections itself, so we
  // just trust the CLI and let downstream code call it directly.
  if (isEmbedded) {
    return {
      success: true,
      port: null,
      message: 'Embedded Dolt (managed by bd CLI)',
      started: false,
    };
  }

  // Check if this workspace uses Dolt backend (explicit or inferred from dolt/ dir)
  if (meta.backend !== 'dolt' && !hasDoltDir) {
    return {
      success: false,
      port: null,
      message: 'Workspace does not use Dolt backend',
      started: false,
    };
  }

  // Check if Dolt is initialized
  if (!hasDoltDir) {
    return {
      success: false,
      port: null,
      message: `Dolt not initialized at ${doltDir}`,
      started: false,
    };
  }

  // Check if we already manage this workspace (in-memory tracking)
  const managedPort = getManagedPort(workspaceRoot);
  if (managedPort) {
    const running = await isPortInUse(managedPort, '127.0.0.1');
    if (running) {
      if (!initVerified.has(workspaceRoot)) {
        await ensureBeadsInitialized(workspaceRoot);
        initVerified.add(workspaceRoot);
      }
      return {
        success: true,
        port: managedPort,
        message: `Dolt already managed on port ${managedPort}`,
        started: false,
      };
    }
    // Managed process died — clean up and re-start below
    managedProcesses.delete(workspaceRoot);
  }

  // Check preferred port from metadata — trust it if something is listening
  const preferredPort = typeof meta.dolt_server_port === 'number' ? meta.dolt_server_port : null;
  if (preferredPort) {
    const listening = await isPortInUse(preferredPort, '127.0.0.1');
    if (listening) {
      // Port is in use and metadata says it's ours — trust it.
      if (!initVerified.has(workspaceRoot)) {
        await ensureBeadsInitialized(workspaceRoot);
        initVerified.add(workspaceRoot);
      }
      return {
        success: true,
        port: preferredPort,
        message: `Dolt already running on port ${preferredPort}`,
        started: false,
      };
    }
  }

  // Nothing listening on the preferred port (or no preferred port) — start a new server
  try {
    const result = await startDoltServer(doltDir, workspaceRoot, preferredPort ?? undefined);
    const actualPort = result.port;

    // Update metadata.json with actual port
    updateBeadsMetadata(workspaceRoot, { dolt_server_port: actualPort });

    // Update bd config to use the new port
    try {
      const bin = findBdBinary();
      const execAsync = promisify(execFile);
      await execAsync(bin, ['config', 'set', 'dolt.port', String(actualPort)], {
        cwd: workspaceRoot,
        timeout: 10000,
      });
    } catch {
      // Best effort — bd config might not be available
    }

    // Auto-initialize bd if needed (creates issues table, sets prefix)
    await ensureBeadsInitialized(workspaceRoot);
    initVerified.add(workspaceRoot);

    return {
      success: true,
      port: actualPort,
      message: `Started Dolt on port ${actualPort}`,
      started: true,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, port: null, message: `Failed to start Dolt: ${msg}`, started: false };
  }
}

/**
 * Ensure bd is initialized for a workspace (issues table exists, prefix set).
 * Auto-runs `bd init` if needed. Safe to call repeatedly — no-ops if already initialized.
 * This prevents the "table not found: issues" error when switching to workspaces
 * that have Dolt but were never properly initialized with bd.
 */
export async function ensureBeadsInitialized(workspaceRoot: string): Promise<void> {
  const bin = findBdBinary();
  const execAsync = promisify(execFile);

  // Check if issue_prefix is set (indicates bd init was run). A failed or
  // timed-out read is NOT "uninitialized" — under Dolt load that misread
  // force-reinitialized a real workspace (lo-bk26).
  // Look for a database BEFORE asking bd anything: on bd 1.0.3 the probe below
  // creates .beads/embeddeddolt in an uninitialized folder, which would then
  // read as "a database exists" and block the init (lo-oy36, same quirk as lo-1p6v).
  const databaseBefore = hasBeadsDatabase(workspaceRoot);
  let prefixRead: PrefixRead;
  try {
    const { stdout, stderr } = await execAsync(bin, ['config', 'get', 'issue_prefix'], {
      cwd: workspaceRoot,
      timeout: 10000,
    });
    prefixRead = classifyPrefixRead({ ok: true, stdout, stderr });
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string };
    prefixRead = classifyPrefixRead({ ok: false, stdout: e.stdout, stderr: e.stderr });
  }
  if (!shouldAutoInitBeads(prefixRead, databaseBefore)) {
    if (prefixRead !== 'set') {
      console.warn(
        `[dolt-manager] Not auto-initializing beads in ${workspaceRoot}: ` +
          `issue_prefix read was "${prefixRead}" and/or a beads database already exists (lo-bk26)`,
      );
    }
    return;
  }

  // Derive prefix from directory name (e.g. "my-app" → "myapp-")
  const { basename } = await import('node:path');
  const dirName = basename(workspaceRoot)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const prefix = `${dirName}-`;

  try {
    // Never --force: no database exists here (checked above), and a plain init
    // fails safely if one appears in between (lo-bk26).
    const snapshot = await snapshotBeforeAutomaticInit(workspaceRoot);
    try {
      await execAsync(bin, ['init', '--prefix', prefix, ...BD_INIT_AUTOMATIC], {
        cwd: workspaceRoot,
        timeout: 30000,
      });
    } finally {
      await restoreAfterAutomaticInit(snapshot);
    }
  } catch {
    // Best effort — bd init might fail for various reasons
  }
}
