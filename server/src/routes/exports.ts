import { Router } from 'express';
import type { Request, Response } from 'express';
import { getActiveWorkspace } from '../services/active-workspace.js';
import { join, resolve } from 'node:path';
import { existsSync, createReadStream } from 'node:fs';

const router = Router();

/**
 * GET /api/exports/:filename — Serve exported HTML files.
 * Security: rejects path traversal attempts with 403.
 */
router.get('/:filename', (req: Request, res: Response) => {
  try {
    const workspace = getActiveWorkspace();
    if (!workspace) {
      res.status(404).json({ error: 'No BEADS workspace found' });
      return;
    }

    const filename = req.params.filename as string;
    if (!filename) {
      res.status(400).json({ error: 'Missing filename' });
      return;
    }

    // Security: reject path traversal
    if (filename.includes('..') || filename.includes('/') || filename.includes('\\') || filename.startsWith('.')) {
      res.status(403).json({ error: 'Path traversal not allowed' });
      return;
    }

    const exportsDir = join(workspace.root, 'exports');
    const filePath = resolve(exportsDir, filename);

    if (!filePath.startsWith(resolve(exportsDir))) {
      res.status(403).json({ error: 'Path traversal not allowed' });
      return;
    }

    if (!existsSync(filePath)) {
      res.status(404).json({ error: 'Export not found' });
      return;
    }

    res.setHeader('Content-Type', 'text/html');
    createReadStream(filePath).pipe(res);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to serve export', message });
  }
});

export default router;
