import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

const exec = promisify(execFile);

/**
 * Undo what bd 1.0.3's `bd init` does to the user's repo when Loupe runs it on
 * its own (first-run seed init, auto-init), so the user finds their files and
 * staging area as they left them (lo-d21t, lo-mgsj):
 *
 * - it appends a block to the repo's `.gitignore`;
 * - it REPLACES an existing `.beads/.gitignore` with its own template;
 * - it git-adds what it touches;
 * - with `--setup-exclude` it appends `.beads/`, `**\/RECOVERY*.md` and
 *   `**\/SESSION*.md` to `.git/info/exclude`. The last two hide the user's own
 *   untracked files of those names anywhere in the repo, so only the `.beads`
 *   lines are kept (they hide bd's local state: embeddeddolt/, backup/, ...).
 */
const RESTORED_FILES = ['.gitignore', '.beads/.gitignore'];

export interface InitSnapshot {
  root: string;
  files: Map<string, string | null>;
  excludePath: string | null;
  excludeBefore: string | null;
  /** Tracked paths with nothing staged before init: their index entry is put back. */
  restoreIndexFor: string[];
}

function readOrNull(path: string): string | null {
  return existsSync(path) ? readFileSync(path, 'utf-8') : null;
}

/** Path of the repo's info/exclude file, or null when `root` is not in a git repo. */
async function excludeFile(root: string): Promise<string | null> {
  try {
    const { stdout } = await exec('git', ['rev-parse', '--git-path', 'info/exclude'], {
      cwd: root,
    });
    const p = stdout.trim();
    if (!p) return null;
    return isAbsolute(p) ? p : join(root, p);
  } catch {
    return null;
  }
}

/** Of `paths`, those tracked in `root`'s git repo with no staged change (none if not a repo). */
async function pathsWithNothingStaged(root: string, paths: string[]): Promise<string[]> {
  const clean: string[] = [];
  for (const p of paths) {
    try {
      await exec('git', ['ls-files', '--error-unmatch', '--', p], { cwd: root });
      await exec('git', ['diff', '--cached', '--quiet', '--', p], { cwd: root });
      clean.push(p);
    } catch {
      // not a repo, untracked, or already has staged changes: leave its index entry alone
    }
  }
  return clean;
}

/**
 * `before` plus only the lines bd added that name `.beads` paths. Lines already
 * in `before` are never removed.
 */
export function keepBeadsExcludeLines(before: string | null, after: string): string {
  const base = before ?? '';
  const had = new Set(base.split('\n'));
  const added = after
    .split('\n')
    .filter((l) => !had.has(l))
    .filter((l) => l.trim().startsWith('.beads'));
  if (added.length === 0) return base;
  const sep = base === '' || base.endsWith('\n') ? '' : '\n';
  return `${base}${sep}${added.join('\n')}\n`;
}

export async function snapshotBeforeAutomaticInit(root: string): Promise<InitSnapshot> {
  const files = new Map<string, string | null>();
  for (const f of RESTORED_FILES) files.set(f, readOrNull(join(root, f)));
  const excludePath = await excludeFile(root);
  return {
    root,
    files,
    excludePath,
    excludeBefore: excludePath ? readOrNull(excludePath) : null,
    restoreIndexFor: await pathsWithNothingStaged(root, [...RESTORED_FILES, '.beads/issues.jsonl']),
  };
}

export async function restoreAfterAutomaticInit(s: InitSnapshot): Promise<void> {
  for (const [f, before] of s.files) {
    const p = join(s.root, f);
    try {
      if (before === null) {
        // A .beads/.gitignore bd created where there was none is kept: it is
        // inside bd's own new folder and ignores its local state.
        if (f === '.gitignore') rmSync(p, { force: true });
      } else if (readOrNull(p) !== before) {
        writeFileSync(p, before);
      }
    } catch {
      // best effort
    }
  }
  if (s.excludePath) {
    const after = readOrNull(s.excludePath);
    if (after !== null && after !== s.excludeBefore) {
      try {
        writeFileSync(s.excludePath, keepBeadsExcludeLines(s.excludeBefore, after));
      } catch {
        // best effort
      }
    }
  }
  if (s.restoreIndexFor.length > 0) {
    await exec('git', ['reset', '-q', '--', ...s.restoreIndexFor], { cwd: s.root }).catch(
      () => undefined,
    );
  }
}
