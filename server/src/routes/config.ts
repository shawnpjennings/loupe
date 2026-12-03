import { Router } from 'express';
import type { Request, Response } from 'express';
import { loadConfig, saveConfig } from '../services/workspace.js';
import { getActiveWorkspace } from '../services/active-workspace.js';
import type { LoupeConfig } from '../types.js';

const router = Router();

/**
 * GET /api/config — Returns current workspace config.
 */
router.get('/', (_req: Request, res: Response) => {
  try {
    const workspace = getActiveWorkspace();
    if (!workspace) {
      res.status(404).json({ error: 'No BEADS workspace found' });
      return;
    }

    res.json(workspace.config);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to load config', message });
  }
});

/**
 * PUT /api/config — Updates .loupe.json in workspace root.
 */
router.put('/', (req: Request, res: Response) => {
  try {
    const workspace = getActiveWorkspace();
    if (!workspace) {
      res.status(404).json({ error: 'No BEADS workspace found' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const current = loadConfig(workspace.root);

    const updated: LoupeConfig = {
      screenshotDir:
        typeof body.screenshotDir === 'string' ? body.screenshotDir : current.screenshotDir,
      defaultTemplate:
        typeof body.defaultTemplate === 'string' ? body.defaultTemplate : current.defaultTemplate,
      defaultPriority:
        typeof body.defaultPriority === 'number' ? body.defaultPriority : current.defaultPriority,
    };

    saveConfig(workspace.root, updated);
    res.json(updated);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to update config', message });
  }
});

export default router;
