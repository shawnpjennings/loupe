import { Router } from 'express';
import type { Request, Response } from 'express';
import {
  detectWorkspace,
  registerWorkspace,
  unregisterWorkspace,
  loadGlobalWorkspaces,
  getWorkspaceDisplayName,
  setWorkspaceDisplayName,
  isValidBeadsWorkspace,
} from '../services/workspace.js';
import { getActiveWorkspace, setActiveWorkspace } from '../services/active-workspace.js';
import { getDoltStatus, ensureDoltForWorkspace } from '../services/dolt-manager.js';
import { runSetupWizard } from '../services/setup-wizard.js';
import { basename, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { readdirSync, existsSync } from 'node:fs';
import { getAliveWorkspaces } from '../services/beads-sdk-client.js';
import { getAllIssuesCached, warmIssuesCache } from '../services/issues-cache.js';
import type { BdIssue } from '../services/bd-cli.js';
import { invalidateBdHealth } from '../services/bd-cli.js';

const router = Router();

/**
 * GET /api/workspace — Get the active workspace info.
 */
router.get('/', (_req: Request, res: Response) => {
  try {
    const workspace = getActiveWorkspace();
    if (!workspace) {
      res.status(404).json({
        error: 'No BEADS workspace found',
        message: 'Could not find a .beads/ directory in any parent of ' + process.cwd(),
      });
      return;
    }

    // Auto-register the workspace in the global registry
    registerWorkspace(workspace.root);

    res.json({ ...workspace, name: basename(workspace.root) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Workspace detection failed', message });
  }
});

/**
 * GET /api/workspace/list — List all registered workspaces.
 */
router.get('/list', (_req: Request, res: Response) => {
  try {
    const paths = loadGlobalWorkspaces();
    const active = getActiveWorkspace();
    const workspaces = paths.map((p) => ({
      path: p,
      name: getWorkspaceDisplayName(p),
      active: active?.root === p,
      valid: isValidBeadsWorkspace(p),
    }));
    res.json({ workspaces });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to list workspaces', message });
  }
});

/**
 * Fetch open count and last-active time for a single workspace.
 * Ensures Dolt is running before querying, then uses bd CLI.
 * Returns { openCount: 0, lastActive: null, error?: string } on any failure.
 */
async function getWorkspaceMetadata(
  wsPath: string,
): Promise<{ openCount: number; lastActive: string | null; error?: string }> {
  const TIMEOUT = 8000; // Slightly longer to allow Dolt startup

  try {
    // Ensure Dolt is running for this workspace first
    const doltResult = await ensureDoltForWorkspace(wsPath);
    if (!doltResult.success) {
      return { openCount: 0, lastActive: null, error: doltResult.message };
    }

    const result = await Promise.race([
      (async () => {
        // Cached (lo-6ct5): the first call per workspace still pays the bd
        // cost, but the 8s race below caps it and the background fetch
        // populates the cache so later metadata polls are instant.
        // Cached objects carry updated_at even though BdIssue doesn't type it.
        const allBeads = (await getAllIssuesCached(wsPath)) as Array<{
          status: string;
          updated_at?: string;
        }>;
        const openBeads = allBeads.filter((b) => b.status === 'open' || b.status === 'in_progress');
        // Find most recently updated bead
        let lastActive: string | null = null;
        const withTimestamps = allBeads.filter((b) => b.updated_at);
        if (withTimestamps.length > 0) {
          const sorted = [...withTimestamps].sort(
            (a, b) => new Date(b.updated_at!).getTime() - new Date(a.updated_at!).getTime(),
          );
          lastActive = sorted[0].updated_at!;
        }
        return { openCount: openBeads.length, lastActive };
      })(),
      new Promise<{ openCount: number; lastActive: string | null }>((_, reject) =>
        setTimeout(() => reject(new Error('timeout')), TIMEOUT),
      ),
    ]);
    return result;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return { openCount: 0, lastActive: null, error: msg };
  }
}

/**
 * GET /api/workspace/list/metadata — Fetch bead metadata for all registered workspaces.
 * Returns { metadata: Record<string, { openCount: number; lastActive: string | null }> }
 * This is a separate lazy endpoint so the workspace list renders immediately.
 */
router.get('/list/metadata', async (_req: Request, res: Response) => {
  try {
    const paths = loadGlobalWorkspaces();
    const validPaths = paths.filter((p) => isValidBeadsWorkspace(p));

    const entries = await Promise.all(
      validPaths.map(async (p) => {
        const meta = await getWorkspaceMetadata(p);
        return [p, meta] as const;
      }),
    );

    const metadata: Record<string, { openCount: number; lastActive: string | null }> =
      Object.fromEntries(entries);

    res.json({ metadata });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to fetch workspace metadata', message });
  }
});

/**
 * Fetch the full bead list for a single workspace WITHOUT switching the active
 * workspace. Ensures Dolt is running, then reads via the per-workspace cache.
 * Returns { beads: [], error } on any failure so one bad workspace cannot break
 * the whole Mission Control view. (lo-cnh)
 */
async function getWorkspaceBeads(wsPath: string): Promise<{ beads: BdIssue[]; error?: string }> {
  const TIMEOUT = 8000;
  try {
    const doltResult = await ensureDoltForWorkspace(wsPath);
    if (!doltResult.success) {
      return { beads: [], error: doltResult.message };
    }
    const beads = await Promise.race([
      getAllIssuesCached(wsPath),
      new Promise<BdIssue[]>((_, reject) =>
        setTimeout(() => reject(new Error('timeout')), TIMEOUT),
      ),
    ]);
    return { beads };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return { beads: [], error: msg };
  }
}

/**
 * GET /api/workspace/mission-control — Per-workspace bead lists for the Mission
 * Control view. One entry per registered + valid workspace, fetched in parallel
 * without switching the active workspace. Per-workspace failures surface as an
 * `error` string on that entry rather than failing the whole request. (lo-cnh)
 */
router.get('/mission-control', async (_req: Request, res: Response) => {
  try {
    const paths = loadGlobalWorkspaces();
    const active = getActiveWorkspace();
    const validPaths = paths.filter((p) => isValidBeadsWorkspace(p));

    const workspaces = await Promise.all(
      validPaths.map(async (p) => {
        const { beads, error } = await getWorkspaceBeads(p);
        return {
          path: p,
          name: getWorkspaceDisplayName(p),
          active: active?.root === p,
          beads,
          ...(error ? { error } : {}),
        };
      }),
    );

    res.json({ workspaces });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to fetch mission control data', message });
  }
});

/**
 * POST /api/workspace/switch — Switch to a different workspace.
 * Auto-starts Dolt server for the workspace if needed.
 */
router.post('/switch', async (req: Request, res: Response) => {
  try {
    const { path } = req.body as { path?: string };
    if (!path || typeof path !== 'string') {
      res.status(400).json({ error: 'Missing "path" field' });
      return;
    }

    const workspace = detectWorkspace(path);
    if (!workspace) {
      res.status(404).json({ error: `No .beads/ directory found at or above ${path}` });
      return;
    }

    // Ensure Dolt is running for this workspace before switching
    const doltResult = await ensureDoltForWorkspace(workspace.root);

    setActiveWorkspace(workspace);
    registerWorkspace(workspace.root);
    // A switch re-verifies bd health for the target instead of trusting a
    // cached answer (lo-6k1h).
    invalidateBdHealth(workspace.root);

    // Warm the issue-list cache for the workspace we just switched to so the
    // first GET /api/issues/all doesn't pay the cold bd-CLI cost (lo-6ct5).
    warmIssuesCache(workspace.root);

    res.json({
      ...workspace,
      name: basename(workspace.root),
      dolt: doltResult,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to switch workspace', message });
  }
});

/**
 * GET /api/workspace/detect?path=<encodedPath> — Detect workspace for a given path.
 * Returns workspace info or 404 if no workspace found.
 */
router.get('/detect', (req: Request, res: Response) => {
  try {
    const pathParam = req.query.path;
    if (!pathParam || typeof pathParam !== 'string') {
      res.status(400).json({ error: 'Missing "path" query parameter' });
      return;
    }

    const workspace = detectWorkspace(pathParam);
    if (!workspace) {
      res.status(404).json({ error: `No .beads/ directory found at or above ${pathParam}` });
      return;
    }

    res.json({ ...workspace, name: basename(workspace.root) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Workspace detection failed', message });
  }
});

/**
 * POST /api/workspace/scan — Scan a directory for .beads/ and register it.
 */
router.post('/scan', (req: Request, res: Response) => {
  try {
    const { path } = req.body as { path?: string };
    if (!path || typeof path !== 'string') {
      res.status(400).json({ error: 'Missing "path" field' });
      return;
    }

    const workspace = detectWorkspace(path);
    if (!workspace) {
      res.status(404).json({ error: `No .beads/ directory found at or above ${path}` });
      return;
    }

    registerWorkspace(workspace.root);

    res.json({ registered: true, ...workspace, name: basename(workspace.root) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to scan directory', message });
  }
});

/**
 * POST /api/workspace/bulk-scan — Scan immediate subdirectories of a root path
 * for valid BEADS workspaces and register any newly discovered ones.
 * Body: { rootPath: string }
 */
router.post('/bulk-scan', (req: Request, res: Response) => {
  try {
    const { rootPath } = req.body as { rootPath?: string };
    if (!rootPath || typeof rootPath !== 'string') {
      res.status(400).json({ error: 'Missing "rootPath" field' });
      return;
    }

    // Normalize ~ to home directory
    let resolved = rootPath;
    if (resolved.startsWith('~/') || resolved === '~') {
      resolved = join(homedir(), resolved.slice(1));
    }

    if (!existsSync(resolved)) {
      res.status(404).json({ error: `Directory does not exist: ${rootPath}` });
      return;
    }

    const alreadyRegistered = new Set(loadGlobalWorkspaces());
    const discovered: string[] = [];
    const skipped: string[] = [];

    let entries;
    try {
      entries = readdirSync(resolved, { withFileTypes: true });
    } catch {
      res.status(500).json({ error: `Could not read directory: ${rootPath}` });
      return;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith('.')) continue;

      const fullPath = join(resolved, entry.name);

      if (!isValidBeadsWorkspace(fullPath)) {
        skipped.push(entry.name);
        continue;
      }

      const resolvedFull = resolve(fullPath);
      if (alreadyRegistered.has(resolvedFull)) {
        skipped.push(entry.name);
        continue;
      }

      registerWorkspace(fullPath);
      discovered.push(entry.name);
    }

    res.json({ discovered, skipped, total: discovered.length });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Bulk scan failed', message });
  }
});

/**
 * GET /api/workspace/dolt-status — Get Dolt server status for active workspace.
 */
router.get('/dolt-status', async (_req: Request, res: Response) => {
  try {
    const workspace = getActiveWorkspace();
    if (!workspace) {
      res.status(404).json({ error: 'No active workspace' });
      return;
    }
    const status = await getDoltStatus(workspace.beadsDir, workspace.root);
    res.json(status);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to get Dolt status', message });
  }
});

/**
 * POST /api/workspace/setup — Run the full BEADS setup wizard for a project directory.
 *
 * Body: { path: string, prefix?: string }
 *
 * This handles the entire painful sequence:
 * 1. Create .beads/ if missing
 * 2. Run `dolt init` if needed
 * 3. Start dolt sql-server on an available port
 * 4. Configure bd to use that port
 * 5. Run `bd init` with prefix
 */
router.post('/setup', async (req: Request, res: Response) => {
  try {
    const { path: projectPath, prefix } = req.body as { path?: string; prefix?: string };
    if (!projectPath || typeof projectPath !== 'string') {
      res.status(400).json({ error: 'Missing "path" field' });
      return;
    }

    const result = await runSetupWizard(projectPath, prefix);

    // If setup succeeded, auto-switch to this workspace
    if (result.success) {
      const workspace = detectWorkspace(projectPath);
      if (workspace) {
        setActiveWorkspace(workspace);
        registerWorkspace(workspace.root);
        invalidateBdHealth(workspace.root);
      }
    }

    res.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Setup wizard failed', message });
  }
});

/**
 * GET /api/workspace/auto-discover — Scan ~/projects/ for BEADS workspaces
 * and auto-register any found. This fixes the problem where projects like `myapp`
 * have active BEADS tasks but don't appear in Loupe because nobody typed
 * their path in.
 */
router.get('/auto-discover', async (_req: Request, res: Response) => {
  try {
    const home = homedir();

    // Try beads-sdk alive workspaces first
    const alive = await getAliveWorkspaces();
    if (alive.length > 0) {
      const discovered: string[] = [];
      for (const ws of alive) {
        // Skip the home directory and invalid workspaces
        if (ws.path === home) continue;
        if (!isValidBeadsWorkspace(ws.path)) continue;
        registerWorkspace(ws.path);
        discovered.push(ws.path);
      }
      res.json({ discovered, source: 'beads-sdk' });
      return;
    }

    // Fallback: manual ~/projects scan
    const projectsDir = join(homedir(), 'projects');

    if (!existsSync(projectsDir)) {
      res.json({ discovered: [], message: '~/projects does not exist' });
      return;
    }

    const discovered: string[] = [];

    let entries;
    try {
      entries = readdirSync(projectsDir, { withFileTypes: true });
    } catch {
      res.json({ discovered: [], message: 'Could not read ~/projects' });
      return;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith('.')) continue;

      const fullPath = join(projectsDir, entry.name);

      // Skip the home directory and invalid workspaces
      if (fullPath === home) continue;
      if (!isValidBeadsWorkspace(fullPath)) continue;

      registerWorkspace(fullPath);
      discovered.push(fullPath);
    }

    res.json({ discovered, source: 'filesystem' });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Auto-discover failed', message });
  }
});

/**
 * PUT /api/workspace/update — Update display name for a workspace.
 * Body: { path: string, displayName: string }
 */
router.put('/update', (req: Request, res: Response) => {
  try {
    const { path: wsPath, displayName } = req.body as { path?: string; displayName?: string };
    if (!wsPath || typeof wsPath !== 'string') {
      res.status(400).json({ error: 'Missing "path" field' });
      return;
    }
    if (!displayName || typeof displayName !== 'string') {
      res.status(400).json({ error: 'Missing "displayName" field' });
      return;
    }

    const workspaces = loadGlobalWorkspaces();
    if (!workspaces.includes(wsPath)) {
      res.status(404).json({ error: 'Workspace not found in registry' });
      return;
    }

    setWorkspaceDisplayName(wsPath, displayName.trim());
    res.json({ success: true, name: displayName.trim() });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to update workspace', message });
  }
});

/**
 * DELETE /api/workspace/remove — Remove workspace from registry (does NOT delete files).
 * Body: { path: string }
 */
router.delete('/remove', (req: Request, res: Response) => {
  try {
    const { path: wsPath } = req.body as { path?: string };
    if (!wsPath || typeof wsPath !== 'string') {
      res.status(400).json({ error: 'Missing "path" field' });
      return;
    }

    // Cannot delete the active workspace
    const active = getActiveWorkspace();
    if (active && active.root === wsPath) {
      res.status(400).json({ error: 'Cannot remove the currently active workspace' });
      return;
    }

    const removed = unregisterWorkspace(wsPath);
    if (!removed) {
      res.status(404).json({ error: 'Workspace not found in registry' });
      return;
    }

    res.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to remove workspace', message });
  }
});

export default router;
