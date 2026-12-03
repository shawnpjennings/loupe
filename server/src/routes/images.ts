import { Router } from 'express';
import type { Request, Response } from 'express';
import { getActiveWorkspace } from '../services/active-workspace.js';
import { saveImage } from '../services/image-save.js';
import { join, resolve, extname } from 'node:path';
import { existsSync, createReadStream, unlinkSync } from 'node:fs';

const router = Router();

interface ImageSaveBody {
  data: string;
  filename: string;
}

/**
 * POST /api/images — Save a base64-encoded PNG to the workspace screenshot directory.
 */
router.post('/', (req: Request, res: Response) => {
  try {
    const workspace = getActiveWorkspace();
    if (!workspace) {
      res.status(404).json({ error: 'No BEADS workspace found' });
      return;
    }

    const body = req.body as Partial<ImageSaveBody>;

    if (!body.data || typeof body.data !== 'string') {
      res.status(400).json({ error: 'Missing or invalid "data" field (base64 string expected)' });
      return;
    }

    if (!body.filename || typeof body.filename !== 'string') {
      res.status(400).json({ error: 'Missing or invalid "filename" field' });
      return;
    }

    const result = saveImage(
      workspace.root,
      workspace.config.screenshotDir,
      body.data,
      body.filename,
    );

    res.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to save image', message });
  }
});

/**
 * GET /api/images/:filename — Serve an image from the workspace screenshot directory.
 * Security: rejects path traversal attempts with 403.
 */
router.get('/:filename', (req: Request, res: Response) => {
  try {
    const workspace = getActiveWorkspace();
    if (!workspace) {
      res.status(404).json({ error: 'No BEADS workspace found' });
      return;
    }

    const filename = req.params.id ?? req.params.filename ?? (req.params as Record<string, string>)[0];
    if (!filename || typeof filename !== 'string') {
      res.status(400).json({ error: 'Missing filename' });
      return;
    }

    // Security: reject path traversal
    if (filename.includes('..') || filename.includes('/') || filename.includes('\\') || filename.startsWith('.')) {
      res.status(403).json({ error: 'Path traversal not allowed' });
      return;
    }

    const screenshotDir = join(workspace.root, workspace.config.screenshotDir);
    const filePath = resolve(screenshotDir, filename);

    // Double-check resolved path is within screenshot dir
    if (!filePath.startsWith(resolve(screenshotDir))) {
      res.status(403).json({ error: 'Path traversal not allowed' });
      return;
    }

    if (!existsSync(filePath)) {
      res.status(404).json({ error: 'Image not found' });
      return;
    }

    const ext = extname(filename).toLowerCase();
    const contentType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    createReadStream(filePath).pipe(res);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to serve image', message });
  }
});

/**
 * DELETE /api/images/:filename — Remove an image from the workspace screenshot
 * directory. Used when a canvas slot is re-saved after more annotation: the new
 * flatten replaces the earlier file (lo-8az5). Same traversal guard as GET.
 */
router.delete('/:filename', (req: Request, res: Response) => {
  try {
    const workspace = getActiveWorkspace();
    if (!workspace) {
      res.status(404).json({ error: 'No BEADS workspace found' });
      return;
    }

    const filename = req.params.filename;
    if (!filename || typeof filename !== 'string') {
      res.status(400).json({ error: 'Missing filename' });
      return;
    }

    if (filename.includes('..') || filename.includes('/') || filename.includes('\\') || filename.startsWith('.')) {
      res.status(403).json({ error: 'Path traversal not allowed' });
      return;
    }

    const screenshotDir = join(workspace.root, workspace.config.screenshotDir);
    const filePath = resolve(screenshotDir, filename);
    if (!filePath.startsWith(resolve(screenshotDir))) {
      res.status(403).json({ error: 'Path traversal not allowed' });
      return;
    }

    if (!existsSync(filePath)) {
      res.status(404).json({ error: 'Image not found' });
      return;
    }

    unlinkSync(filePath);
    res.json({ deleted: filename });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to delete image', message });
  }
});

export default router;
