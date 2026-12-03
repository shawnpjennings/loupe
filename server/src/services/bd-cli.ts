import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { accessSync, constants, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { createSingleFlightCache } from './single-flight-cache.js';
import { withNormalizedLabels } from './issue-labels.js';
import { hasBeadsDatabase } from './beads-init-guard.js';
import { waitForSeedInit } from './seed-init-state.js';
import { applyBdEnvDefaults } from './bd-env-defaults.js';

const execFileAsync = promisify(execFile);

export interface BdIssue {
  id: string;
  title: string;
  status: string;
  priority: string;
  type: string;
  labels: string[];
  /** Authoritative parent id from bd's parent-child dependency edge (bd list --json
   *  returns this directly). Preferred over dotted-ID inference. (lo-4g5f) */
  parent?: string | null;
  parent_id?: string;
  parent_title?: string;
}

export interface BdCreateArgs {
  title: string;
  /** Explicit issue ID (bd create --id, e.g. 'proj-foo'). Omit to let bd auto-generate. */
  id?: string;
  description?: string;
  type?: string;
  priority?: number;
  labels?: string[];
  acceptance_criteria?: string;
  notes?: string;
  design?: string;
  parent?: string;
  /** Each entry is either 'id' or 'type:id' (e.g. 'related:lo-abc'). Maps to bd's --deps flag. */
  deps?: string[];
}

export interface BdListFilters {
  status?: string;
  label?: string;
  type?: string;
}

export interface BdUpdateArgs {
  status?: string;
  claim?: boolean;
  priority?: number;
  title?: string;
  description?: string;
  labels?: string[];
  type?: string;
  acceptance_criteria?: string;
  /** REPLACES the bead's notes (bd --notes). Use append_notes to add to them. */
  notes?: string;
  /** Adds to the bead's notes (bd --append-notes) — e.g. a close note (lo-uoxg). */
  append_notes?: string;
  design?: string;
  parent?: string;
}

export interface BdShowResult {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: number;
  issue_type: string;
  owner: string;
  created_at: string;
  created_by: string;
  updated_at: string;
  labels: string[];
  acceptance_criteria?: string;
  design?: string;
  notes?: string;
  /** Raw dependencies array from `bd show --json`. */
  dependencies?: Array<{
    id: string;
    title: string;
    status: string;
    priority: number;
    issue_type: string;
    dependency_type: string;
  }>;
}

function isUsableBdBinary(candidate: string): boolean {
  if (!existsSync(candidate)) return false;
  try {
    accessSync(candidate, constants.X_OK);
    return true;
  } catch {
    // Some installs (symlinks, wrapper scripts) may not report X_OK — still try.
    return existsSync(candidate);
  }
}

/** Infer a Linux home directory from cwd (WSL UNC paths or /home/user/...). */
function linuxHomeFromCwd(): string | null {
  const normalized = process.cwd().replace(/\\/g, '/');
  const unix = normalized.match(/^\/home\/([^/]+)/);
  if (unix) return `/home/${unix[1]}`;
  const wsl = normalized.match(/\/\/wsl(?:\.localhost|\$)\/[^/]+\/home\/([^/]+)/i);
  if (wsl) return `/home/${wsl[1]}`;
  return null;
}

/** Well-known install locations when Node's PATH is stripped (npm dev, IDE). */
export function getBdBinaryCandidates(): string[] {
  const seen = new Set<string>();
  const add = (candidate: string) => {
    if (!seen.has(candidate)) seen.add(candidate);
  };

  const home = homedir();
  add(path.join(home, '.local', 'bin', 'bd'));
  add(path.join(home, 'bin', 'bd'));

  const linuxHome = linuxHomeFromCwd();
  if (linuxHome && linuxHome !== home) {
    add(path.join(linuxHome, '.local', 'bin', 'bd'));
    add(path.join(linuxHome, 'bin', 'bd'));
  }

  add('/usr/local/bin/bd');
  return [...seen];
}

/** PATH for bd child processes — npm/IDE often omit ~/.local/bin and ~/bin. */
export function bdExecEnv(): NodeJS.ProcessEnv {
  const home = homedir();
  const linuxHome = linuxHomeFromCwd();
  const prefix = [
    path.join(home, '.local', 'bin'),
    path.join(home, 'bin'),
    linuxHome ? path.join(linuxHome, '.local', 'bin') : '',
    linuxHome ? path.join(linuxHome, 'bin') : '',
    process.env.PATH ?? '',
  ]
    .filter(Boolean)
    .join(path.delimiter);
  return applyBdEnvDefaults({ ...process.env, PATH: prefix });
}

function whichBdOnPath(): string | null {
  try {
    const found = execFileSync('which', ['bd'], {
      encoding: 'utf8',
      env: bdExecEnv(),
    }).trim();
    return found && isUsableBdBinary(found) ? found : found || null;
  } catch {
    return null;
  }
}

/**
 * Find the bd binary path.
 * Order: BD_BIN env → ~/.local/bin/bd → ~/bin/bd → /usr/local/bin/bd → `which bd` → "bd".
 */
export function findBdBinary(): string {
  const envBin = process.env.BD_BIN;
  if (envBin) {
    if (isUsableBdBinary(envBin)) return envBin;
    throw new Error(`BD_BIN points to non-existent path: ${envBin}`);
  }

  for (const candidate of getBdBinaryCandidates()) {
    if (isUsableBdBinary(candidate)) return candidate;
  }

  const which = whichBdOnPath();
  if (which) return which;

  return 'bd';
}

/**
 * Execute a bd CLI command and return stdout.
 *
 * maxBuffer is bumped well above Node's 1 MB default because bd's JSON output
 * for large workspaces (~1 MB of JSON and up) blows past the default
 * and causes execFile to abort the child with ERR_CHILD_PROCESS_STDIO_MAXBUFFER
 * and an empty stderr — which surfaced to users as the cryptic "Unknown error".
 */
async function runBd(args: string[], cwd?: string, timeoutMs = 30000): Promise<string> {
  const bin = findBdBinary();
  try {
    const { stdout } = await execFileAsync(bin, args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
      env: bdExecEnv(),
    });
    return stdout.trim();
  } catch (err: unknown) {
    if (err && typeof err === 'object') {
      const execErr = err as { stderr?: string; code?: string | number; message?: string };
      if (execErr.code === 'ENOENT') {
        throw new Error(
          `bd CLI not found (tried "${bin}"). Install beads or set BD_BIN in .env to the full path (e.g. ${path.join(homedir(), '.local', 'bin', 'bd')}).`,
        );
      }
      if (execErr.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
        throw new Error(
          `bd ${args[0]} failed: output exceeded maxBuffer — workspace JSON is larger than the configured limit. Raise maxBuffer in runBd().`,
        );
      }
      if ('stderr' in execErr) {
        throw new Error(
          `bd ${args[0]} failed: ${execErr.stderr || execErr.message || 'Unknown error'}`,
        );
      }
    }
    throw err;
  }
}

/**
 * Create a new BEADS issue.
 */
export async function bdCreate(args: BdCreateArgs, cwd?: string): Promise<string> {
  const cmdArgs = ['create', args.title];

  if (args.id) {
    cmdArgs.push('--id', args.id);
  }
  if (args.type) {
    cmdArgs.push('--type', args.type);
  }
  if (args.priority !== undefined) {
    cmdArgs.push('--priority', String(args.priority));
  }
  if (args.description) {
    cmdArgs.push('--description', args.description);
  }
  if (args.labels && args.labels.length > 0) {
    for (const label of args.labels) {
      cmdArgs.push('--label', label);
    }
  }
  if (args.acceptance_criteria !== undefined) {
    cmdArgs.push('--acceptance', args.acceptance_criteria);
  }
  if (args.notes !== undefined) {
    cmdArgs.push('--notes', args.notes);
  }
  if (args.design !== undefined) {
    cmdArgs.push('--design', args.design);
  }
  if (args.parent) {
    cmdArgs.push('--parent', args.parent);
  }
  if (args.deps && args.deps.length > 0) {
    cmdArgs.push('--deps', args.deps.join(','));
  }

  const output = await runBd(cmdArgs, cwd);

  // bd CLI may return exit code 0 even on errors — check for error patterns first
  if (/^\s*Error:/m.test(output) || /not initialized/i.test(output)) {
    // Extract the meaningful part of the error message
    const errorLine =
      output
        .split('\n')
        .find((l) => /Error:/i.test(l))
        ?.trim() || output.trim();
    throw new Error(`bd create failed: ${errorLine}`);
  }

  // Parse the bead ID from output like "✓ Created issue: lo-abc"
  const match = output.match(/Created issue:\s+(\S+)/);
  if (match) {
    return match[1];
  }

  // Fallback: look for any bead-like ID (prefix-hash) in the output
  // Hyphenated prefixes and child suffixes too (still-here-bos, lo-x.1; lo-sy32).
  const idMatch = output.match(/\b(\w+(?:-\w+)*-[a-z0-9]{2,}(?:\.\d+)*)\b/);
  if (idMatch) {
    return idMatch[1];
  }

  throw new Error(`Could not parse bead ID from bd create output: ${output}`);
}

/**
 * Show details of a BEADS issue (raw text).
 */
export async function bdShow(id: string, cwd?: string): Promise<string> {
  return runBd(['show', id], cwd);
}

/**
 * Show details of a BEADS issue as parsed JSON.
 */
export async function bdShowJson(id: string, cwd?: string): Promise<BdShowResult> {
  const output = await runBd(['show', id, '--json'], cwd);
  const parsed = JSON.parse(output);
  // bd show --json returns an array with one element
  const bead = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!bead || !bead.id) {
    throw new Error(`Bead not found: ${id}`);
  }
  return bead as BdShowResult;
}

/**
 * List BEADS issues with optional filters.
 */
export async function bdList(filters?: BdListFilters, cwd?: string): Promise<string> {
  const cmdArgs = ['list'];

  if (filters?.status) {
    cmdArgs.push('--status', filters.status);
  }
  if (filters?.label) {
    cmdArgs.push('--label', filters.label);
  }
  if (filters?.type) {
    cmdArgs.push('--type', filters.type);
  }

  return runBd(cmdArgs, cwd);
}

/**
 * Update a BEADS issue.
 */
export async function bdUpdate(id: string, args: BdUpdateArgs, cwd?: string): Promise<string> {
  const cmdArgs = ['update', id];

  if (args.status) {
    cmdArgs.push('--status', args.status);
  }
  if (args.claim) {
    cmdArgs.push('--claim');
  }
  if (args.priority !== undefined) {
    cmdArgs.push('--priority', String(args.priority));
  }
  if (args.title) {
    cmdArgs.push('--title', args.title);
  }
  if (args.description !== undefined) {
    // Description may contain newlines, quotes, markdown — execFile handles escaping
    cmdArgs.push('--description', args.description);
  }
  if (args.labels) {
    for (const label of args.labels) {
      cmdArgs.push('--set-labels', label);
    }
  }
  if (args.type) {
    cmdArgs.push('--type', args.type);
  }
  if (args.acceptance_criteria !== undefined) {
    cmdArgs.push('--acceptance', args.acceptance_criteria);
  }
  if (args.notes !== undefined) {
    cmdArgs.push('--notes', args.notes);
  }
  if (args.append_notes !== undefined) {
    cmdArgs.push('--append-notes', args.append_notes);
  }
  if (args.design !== undefined) {
    cmdArgs.push('--design', args.design);
  }
  if (args.parent !== undefined) {
    cmdArgs.push('--parent', args.parent);
  }

  return runBd(cmdArgs, cwd);
}

/**
 * Add a dependency between two issues. Default dependency type is 'blocks';
 * use 'related' (or any other bd dep type) to record looser links.
 */
export async function bdAddDep(
  issueId: string,
  dependsOnId: string,
  type: string = 'related',
  cwd?: string,
): Promise<void> {
  await runBd(['dep', 'add', issueId, dependsOnId, '--type', type], cwd);
}

/** Remove the dependency `issueId → dependsOnId` (any type). */
export async function bdRemoveDep(
  issueId: string,
  dependsOnId: string,
  cwd?: string,
): Promise<void> {
  await runBd(['dep', 'remove', issueId, dependsOnId], cwd);
}

/**
 * bd refuses a parent-child link when the same pair already has a `related`
 * link ("already exists with type \"related\" (requested \"parent-child\")").
 * Loupe's "New related bead" makes exactly that link, so such a bead could never
 * become a child (lo-belz).
 */
export function isRelatedBlocksParentError(message: string): boolean {
  return /already exists with type "related"/.test(message);
}

/**
 * Delete a BEADS issue.
 */
export async function bdDelete(id: string, cwd?: string): Promise<string> {
  return runBd(['delete', id, '--force'], cwd);
}

/** Thrown by bdMove when the target folder is not a beads workspace (route → 404). */
export class MoveTargetNotFoundError extends Error {}

/**
 * Move a BEADS issue to another workspace; returns the new id there (lo-mu73).
 *
 * bd 1.0.3 has no `bd move`, so Loupe does what it did: create a copy in the
 * target (title, type, priority, description, labels, acceptance criteria,
 * design, notes plus "(Moved from <id>)"), then close the source with the
 * reason "Moved to <new id>". Dependencies, comments and history are not
 * carried over (same as `bd move`). If closing the source fails, the copy is
 * deleted, so a failed move never leaves the bead in both places.
 */
export async function bdMove(id: string, sourceRoot: string, targetRoot: string): Promise<string> {
  if (!hasBeadsDatabase(targetRoot)) {
    throw new MoveTargetNotFoundError(`Target is not a beads workspace: ${targetRoot}`);
  }
  const src = await bdShowJson(id, sourceRoot);
  const movedNote = `(Moved from ${id})`;
  const newId = await bdCreate(
    {
      title: src.title,
      type: src.issue_type || undefined,
      priority: src.priority,
      description: src.description || undefined,
      labels: src.labels && src.labels.length > 0 ? src.labels : undefined,
      acceptance_criteria: src.acceptance_criteria || undefined,
      design: src.design || undefined,
      notes: src.notes ? `${src.notes}\n\n${movedNote}` : movedNote,
    },
    targetRoot,
  );
  try {
    await runBd(['close', id, '--reason', `Moved to ${newId}`], sourceRoot);
  } catch (err) {
    await bdDelete(newId, targetRoot).catch(() => undefined);
    throw err;
  }
  return newId;
}

/**
 * List recent BEADS issues as parsed JSON.
 */
export async function bdListRecent(limit: number = 10, cwd?: string): Promise<BdIssue[]> {
  const output = await runBd(
    ['list', '--json', '--limit', String(limit), '--sort', 'created'],
    cwd,
  );
  try {
    const parsed = JSON.parse(output);
    if (Array.isArray(parsed)) {
      return parsed as BdIssue[];
    }
    // Some bd versions wrap in { issues: [...] }
    if (parsed.issues && Array.isArray(parsed.issues)) {
      return parsed.issues as BdIssue[];
    }
    return [];
  } catch {
    // If JSON parsing fails, return empty array
    return [];
  }
}

/**
 * List ALL BEADS issues as parsed JSON (no limit).
 */
export async function bdListAll(cwd?: string): Promise<BdIssue[]> {
  // `bd list --json --all` is slow for large workspaces (12-28s; see
  // issues-cache.ts / lo-6ct5). Give it well beyond the 30s default so a
  // background cache refresh on a slow run doesn't abort mid-flight.
  const output = await runBd(['list', '--json', '--all'], cwd, 90_000);
  try {
    const parsed = JSON.parse(output);
    // bd omits `labels` for zero-label beads — normalize to [] (lo-357j).
    if (Array.isArray(parsed)) {
      return (parsed as BdIssue[]).map(withNormalizedLabels);
    }
    if (parsed.issues && Array.isArray(parsed.issues)) {
      return (parsed.issues as BdIssue[]).map(withNormalizedLabels);
    }
    return [];
  } catch {
    return [];
  }
}

export interface BdHealthResult {
  available: boolean;
  initialized: boolean;
  /** Resolved bd binary path (when discoverable). */
  binary?: string;
  message?: string;
}

/**
 * Healthy results are cached per workspace and concurrent checks coalesce
 * (lo-6k1h): every /health, /api/issues/recent|all and Create used to shell
 * out `bd --version` + `bd config get issue_prefix`, and on a sluggish Dolt
 * those piled up into a lockup. Unhealthy results are never cached, so a
 * workspace fixed by `bd init` is picked up on the next request.
 */
const BD_HEALTH_TTL_MS = 5 * 60_000;
const bdHealthCache = createSingleFlightCache<BdHealthResult>({
  ttlMs: BD_HEALTH_TTL_MS,
  shouldCache: (r) => r.available && r.initialized,
});

/** Check if bd CLI is available and the workspace is properly initialized. */
export function bdHealthCheck(cwd?: string): Promise<BdHealthResult> {
  return bdHealthCache.get(cwd ?? process.cwd(), () => uncachedBdHealthCheck(cwd));
}

/** Drop cached health (one workspace, or all) — call on workspace switch / setup. */
export function invalidateBdHealth(cwd?: string): void {
  bdHealthCache.invalidate(cwd);
}

async function uncachedBdHealthCheck(cwd?: string): Promise<BdHealthResult> {
  // Never probe a workspace while its first-run seed init is still running (lo-oy36).
  if (cwd) await waitForSeedInit(cwd);
  let binary: string;
  try {
    binary = findBdBinary();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { available: false, initialized: false, message: msg };
  }

  try {
    await runBd(['--version'], cwd);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'unknown error';
    return {
      available: false,
      initialized: false,
      binary,
      message: `bd CLI not found or not executable (tried ${binary}). ${detail}`,
    };
  }

  // Verify the workspace is actually initialized (has issue_prefix set)
  try {
    const prefixOutput = await runBd(['config', 'get', 'issue_prefix'], cwd);
    if (
      !prefixOutput ||
      prefixOutput.includes('not set') ||
      prefixOutput.includes('not initialized')
    ) {
      return {
        available: true,
        initialized: false,
        binary,
        message:
          'Workspace not initialized: issue_prefix is not set. Run "bd init --prefix <prefix>" in the project directory.',
      };
    }
  } catch {
    return {
      available: true,
      initialized: false,
      binary,
      message: 'Could not read workspace config. The BEADS database may not be initialized.',
    };
  }

  return { available: true, initialized: true, binary };
}

/**
 * List direct children of a parent bead, parsed from `bd children <id> --json`.
 * Returns [] when the bead has no children or the command fails.
 */
export async function bdChildren(parentId: string, cwd?: string): Promise<BdIssue[]> {
  try {
    const output = await runBd(['children', parentId, '--json'], cwd);
    const parsed = JSON.parse(output);
    if (Array.isArray(parsed)) return parsed as BdIssue[];
    if (parsed?.issues && Array.isArray(parsed.issues)) return parsed.issues as BdIssue[];
    return [];
  } catch {
    return [];
  }
}
