import { existsSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect } from '@playwright/test';

const execFileAsync = promisify(execFile);

/**
 * Assert that an image file exists at the given relative path in the workspace.
 */
export function assertImageFileExists(workspaceRoot: string, relativePath: string): void {
  const fullPath = join(workspaceRoot, relativePath);
  expect(existsSync(fullPath)).toBe(true);
}

/**
 * Run `bd show <id>` and return the raw output string.
 */
export async function bdShowRaw(id: string, cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('bd', ['show', id], { cwd, timeout: 10000 });
  return stdout;
}

/**
 * Run `bd show <id> --json` and return parsed JSON.
 */
export async function bdShowJson(id: string, cwd: string): Promise<Record<string, unknown>> {
  const { stdout } = await execFileAsync('bd', ['show', id, '--json'], { cwd, timeout: 10000 });
  const parsed = JSON.parse(stdout);
  if (Array.isArray(parsed) && parsed.length > 0) {
    return parsed[0] as Record<string, unknown>;
  }
  return parsed as Record<string, unknown>;
}

/**
 * Delete the exact screenshot files a test-created bead references in its
 * description (`docs/ticket_images/bead-*.png`). Call BEFORE bdDeleteTestBead
 * so the description is still readable. Creating a bead with a pasted canvas
 * image saves the file server-side — deleting only the bead leaks it
 * (lo-lp39; same cleanup category as lo-so96/lo-8vlv).
 */
export async function unlinkBeadScreenshots(id: string, workspaceRoot: string): Promise<void> {
  try {
    const bead = await bdShowJson(id, workspaceRoot);
    const desc = String(bead.description ?? '');
    for (const m of desc.matchAll(/docs\/ticket_images\/(bead-[^)\s]+\.png)/g)) {
      const p = join(workspaceRoot, 'docs', 'ticket_images', m[1]);
      if (existsSync(p)) {
        try {
          unlinkSync(p);
        } catch {
          /* best effort */
        }
      }
    }
  } catch {
    // Bead may already be gone — nothing to clean.
  }
}

/**
 * Run `bd delete <id>` to clean up test-created beads.
 */
export async function bdDeleteTestBead(id: string, cwd: string): Promise<void> {
  try {
    await execFileAsync('bd', ['delete', id, '--force'], { cwd, timeout: 10000 });
  } catch {
    // Best-effort cleanup
  }
}

/**
 * Fallback cleanup for UI-created test beads whose ID was never recorded
 * (e.g. the success panel timed out AFTER the server created the bead — the
 * lo-9szh leak, lo-ca3w). Deletes beads whose title EXACTLY equals one of
 * the given titles. Titles must be unique per run (include Date.now()) —
 * never pass a generic prefix; `bd list --title` is a substring match, so
 * the exact-equality check below is what keeps this from touching user beads.
 * Returns the IDs it deleted.
 */
export async function bdDeleteByExactTitles(titles: string[], cwd: string): Promise<string[]> {
  const deleted: string[] = [];
  for (const title of titles) {
    try {
      const { stdout } = await execFileAsync(
        'bd',
        ['list', '--all', '--title', title, '--limit', '0', '--json'],
        { cwd, timeout: 15000 },
      );
      const rows = JSON.parse(stdout) as Array<{ id: string; title: string }>;
      for (const row of rows) {
        if (row.title !== title) continue;
        await unlinkBeadScreenshots(row.id, cwd);
        await bdDeleteTestBead(row.id, cwd);
        deleted.push(row.id);
      }
    } catch {
      // Best-effort cleanup
    }
  }
  return deleted;
}

/**
 * Glob-delete files in the workspace screenshot directory whose basename
 * matches any of the given prefixes. Used by specs that exercise the
 * screenshot-upload path to clean up the files those uploads create.
 *
 * IMPORTANT: prefixes must be SPECIFIC to test artifacts (e.g.
 * 'test-screenshot-', 'lo-8j6y-sample-'). Do NOT pass generic prefixes:
 * 'bug-' matches the user's pre-lo-jb5u screenshots, and 'bead-' matches
 * every capture saved since (lo-so96 — a bead- glob deleted real data once).
 * Prefer a snapshot-diff (delete only files that appeared during the run)
 * when the test can't control its artifact names.
 */
export function cleanupScreenshots(workspaceRoot: string, prefixes: string[]): void {
  for (const p of prefixes) {
    if (p === 'bug-' || p === 'bug' || p === 'bead-' || p === 'bead' || p.length < 3) {
      throw new Error(
        `cleanupScreenshots: refused dangerous prefix "${p}" — would delete the user's real screenshots`,
      );
    }
  }
  const dir = join(workspaceRoot, 'docs', 'ticket_images');
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (prefixes.some((p) => name.startsWith(p))) {
      try {
        unlinkSync(join(dir, name));
      } catch {
        /* best effort */
      }
    }
  }
}
