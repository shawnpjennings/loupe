import { Router } from 'express';
import type { Request, Response } from 'express';
import { readdirSync, existsSync, statSync, realpathSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { homedir } from 'node:os';

const router = Router();

export interface DirectoryEntry {
  name: string;
  path: string;
  hasBeads: boolean;
}

export interface BrowseResponse {
  path: string;
  parent: string | null;
  entries: DirectoryEntry[];
}

/**
 * Resolve a path string, expanding ~ to homedir.
 */
function resolvePath(raw: string): string {
  if (raw.startsWith('~')) {
    return join(homedir(), raw.slice(1));
  }
  return resolve(raw);
}

/**
 * GET /api/filesystem/browse?path=<dir>&showBeads=true
 *
 * Lists directories at the given path. Annotates which subdirectories
 * contain a .beads/ folder. Hidden directories (starting with .) are filtered out.
 *
 * Defaults to ~/projects if it exists, otherwise ~.
 */
router.get('/browse', (req: Request, res: Response) => {
  try {
    const rawPath = req.query.path as string | undefined;
    const showBeads = req.query.showBeads !== 'false'; // default true

    // Resolve the target path
    let targetPath: string;
    if (rawPath) {
      targetPath = resolvePath(rawPath);
    } else {
      const projectsDir = join(homedir(), 'projects');
      targetPath = existsSync(projectsDir) ? projectsDir : homedir();
    }

    // Validate: resolve symlinks to prevent loops
    let realPath: string;
    try {
      realPath = realpathSync(targetPath);
    } catch {
      res.status(404).json({ error: 'Directory not found', path: targetPath });
      return;
    }

    // Validate: must exist and be a directory
    try {
      const stat = statSync(realPath);
      if (!stat.isDirectory()) {
        res.status(400).json({ error: 'Path is not a directory', path: realPath });
        return;
      }
    } catch {
      res.status(404).json({ error: 'Directory not found', path: realPath });
      return;
    }

    // Read directory entries
    let dirEntries;
    try {
      dirEntries = readdirSync(realPath, { withFileTypes: true });
    } catch (err: unknown) {
      if (err instanceof Error && 'code' in err && (err as NodeJS.ErrnoException).code === 'EACCES') {
        res.status(403).json({ error: 'Permission denied', path: realPath });
        return;
      }
      throw err;
    }

    // Filter to visible directories only
    const entries: DirectoryEntry[] = [];
    for (const entry of dirEntries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith('.')) continue;

      const fullPath = join(realPath, entry.name);
      let hasBeads = false;

      if (showBeads) {
        try {
          hasBeads = existsSync(join(fullPath, '.beads'));
        } catch {
          // Permission error on individual entry — silently skip
        }
      }

      entries.push({ name: entry.name, path: fullPath, hasBeads });
    }

    // Sort: BEADS workspaces first, then alphabetical
    entries.sort((a, b) => {
      if (a.hasBeads !== b.hasBeads) return a.hasBeads ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    // Compute parent
    const parentDir = dirname(realPath);
    const parent = parentDir === realPath ? null : parentDir;

    const result: BrowseResponse = { path: realPath, parent, entries };
    res.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Browse failed', message });
  }
});

export default router;
