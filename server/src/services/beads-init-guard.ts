import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Guards against auto-running `bd init` on a workspace that already has a
 * beads database (lo-bk26).
 *
 * Incident 2026-10-02: under Dolt load, `bd config get issue_prefix` timed out;
 * the server read the failure as "not initialized" and ran
 * `bd init --prefix loupe- --force` on the REAL Loupe repo — swapping
 * .beads/metadata.json to a fresh embedded store, rewriting hooks, and
 * auto-committing. Auto-init must require BOTH an explicit "not set / not
 * initialized" answer AND proof that no database exists. An error, a
 * timeout, or empty output is "unknown" — never a reason to init.
 */

export type PrefixRead = 'set' | 'not-set' | 'unknown';

/** Classify the outcome of `bd config get issue_prefix`. */
export function classifyPrefixRead(args: {
  ok: boolean;
  stdout?: string;
  stderr?: string;
}): PrefixRead {
  const text = `${args.stdout ?? ''}\n${args.stderr ?? ''}`.toLowerCase();
  if (text.includes('not set') || text.includes('not initialized')) return 'not-set';
  if (args.ok && (args.stdout ?? '').trim().length > 0) return 'set';
  return 'unknown';
}

/**
 * Has `bd init` run here? True when .beads/metadata.json names a
 * `dolt_database`, which bd init writes.
 *
 * Note: metadata.json existing is NOT proof — dolt-manager writes it with only
 * a port before `bd init` ever runs. Nor is `bd list` exiting 0: on bd 1.0.3 it
 * succeeds in a folder with no bd config and quietly creates an embedded store
 * (lo-1p6v).
 */
export function isBdInitialized(workspaceRoot: string): boolean {
  try {
    const meta = JSON.parse(
      readFileSync(join(workspaceRoot, '.beads', 'metadata.json'), 'utf-8'),
    ) as { dolt_database?: unknown };
    return typeof meta.dolt_database === 'string' && meta.dolt_database.length > 0;
  } catch {
    return false;
  }
}

/**
 * bd has initialized this workspace in embedded mode: metadata.json says
 * `dolt_mode: "embedded"` and names a database, and the embedded store is on disk.
 */
export function isEmbeddedBdWorkspace(workspaceRoot: string): boolean {
  if (!isBdInitialized(workspaceRoot)) return false;
  try {
    const meta = JSON.parse(
      readFileSync(join(workspaceRoot, '.beads', 'metadata.json'), 'utf-8'),
    ) as { dolt_mode?: unknown };
    return (
      meta.dolt_mode === 'embedded' && existsSync(join(workspaceRoot, '.beads', 'embeddeddolt'))
    );
  } catch {
    return false;
  }
}

/** Does this workspace provably already hold a beads database? */
export function hasBeadsDatabase(workspaceRoot: string): boolean {
  const beadsDir = join(workspaceRoot, '.beads');
  if (isBdInitialized(workspaceRoot)) return true;
  if (existsSync(join(beadsDir, 'embeddeddolt'))) return true;
  const doltDir = join(beadsDir, 'dolt');
  try {
    return readdirSync(doltDir, { withFileTypes: true }).some(
      (e) => e.isDirectory() && e.name.startsWith('beads'),
    );
  } catch {
    return false;
  }
}

/** Only an explicit "not set" on a workspace with no database may auto-init. */
export function shouldAutoInitBeads(prefix: PrefixRead, databaseExists: boolean): boolean {
  return prefix === 'not-set' && !databaseExists;
}

/**
 * A workspace that carries beads as a git-tracked `.beads/issues.jsonl` but has
 * no database yet: a fresh clone of a repo that ships demo data (lo-oy36).
 * Checked from the filesystem only: on bd 1.0.3 any bd command in such a
 * folder creates `.beads/embeddeddolt`, which would then read as "database".
 */
export function isSeedOnlyWorkspace(workspaceRoot: string): boolean {
  const beadsDir = join(workspaceRoot, '.beads');
  if (!existsSync(join(beadsDir, 'issues.jsonl')) || hasBeadsDatabase(workspaceRoot)) return false;
  // Older bd kept its database in a SQLite file (.beads/*.db); that is not a seed.
  try {
    return !readdirSync(beadsDir).some((f) => f.endsWith('.db'));
  } catch {
    return false;
  }
}

/** The shared id prefix of a seed's beads (e.g. "still-here"), or null if they differ. */
export function seedIssuePrefix(workspaceRoot: string): string | null {
  let text: string;
  try {
    text = readFileSync(join(workspaceRoot, '.beads', 'issues.jsonl'), 'utf-8');
  } catch {
    return null;
  }
  const prefixes = new Set<string>();
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const id = (JSON.parse(line) as { id?: unknown }).id;
      if (typeof id !== 'string' || !id.includes('-')) return null;
      prefixes.add(id.slice(0, id.lastIndexOf('-')));
    } catch {
      return null;
    }
  }
  return prefixes.size === 1 ? [...prefixes][0] : null;
}

/**
 * Flags for every `bd init` Loupe runs (lo-d21t). Without them bd 1.0.3 installs
 * its agent integration into the user's repo: an AGENTS.md block, hooks in
 * .claude/settings.json, .gitignore lines, .beads/hooks, and git core.hooksPath
 * (replacing the repo's own hooks), all staged. Loupe never asked for that.
 */
export const BD_INIT_NO_INTEGRATION = ['--skip-agents', '--skip-hooks'];

/**
 * Extra flag for the bd inits Loupe runs on its own, without the user asking
 * (first-run seed init, auto-init). Without it bd 1.0.3 also makes a git commit
 * in the user's repo ("bd init: initialize beads issue tracking": .beads files +
 * a .gitignore block) under their git identity. --setup-exclude keeps bd's files
 * local through .git/info/exclude instead (lo-d21t).
 */
export const BD_INIT_AUTOMATIC = [...BD_INIT_NO_INTEGRATION, '--setup-exclude'];
