import { Router } from 'express';
import type { Request, Response } from 'express';
import { getActiveWorkspace } from '../services/active-workspace.js';
import {
  bdAddDep,
  bdRemoveDep,
  isRelatedBlocksParentError,
  bdCreate,
  bdDelete,
  bdHealthCheck,
  bdListRecent,
  bdMove,
  MoveTargetNotFoundError,
  bdShowJson,
  bdUpdate,
  bdChildren,
  type BdIssue,
} from '../services/bd-cli.js';
import { isBeadNotFoundError } from '../services/bd-errors.js';
import { ensureDoltForWorkspace } from '../services/dolt-manager.js';
import { getAllIssuesCached, invalidateIssuesCache } from '../services/issues-cache.js';
import { watchBeadMutations, subscribeToChanges } from '../services/beads-sdk-client.js';
import { registerSseClient, broadcastBeadUpdate } from '../services/sse-hub.js';
import { generateExportHtml, extractAllImageUrls } from '../services/export.js';
import type { ExportImage } from '../services/export.js';
import type { IssueCreateRequest } from '../types.js';
import { isValidBeadId } from '../services/bead-id.js';
import { basename, join, resolve } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';

const router = Router();

async function respondIfBdUnhealthy(res: Response, workspaceRoot: string): Promise<boolean> {
  const health = await bdHealthCheck(workspaceRoot);
  if (!health.available) {
    res.status(503).json({
      error: 'bd CLI not available',
      message: health.message || 'The bd command could not be found or executed.',
      binary: health.binary,
      issues: [],
    });
    return true;
  }
  if (!health.initialized) {
    res.status(422).json({
      error: 'Workspace not initialized',
      message: health.message || 'The BEADS workspace is not fully initialized.',
      issues: [],
    });
    return true;
  }
  return false;
}

/**
 * Enrich a list of bd issues with parent_id / parent_title.
 * Prefers the authoritative bd parent-child edge (issue.parent, surfaced by
 * `bd list --json` and the direct Dolt query) and falls back to dotted-suffix
 * inference ('lo-abc.1' → 'lo-abc') for legacy dotted children. (lo-4g5f)
 * parent_title is filled by joining within the same list (no extra bd calls).
 */
function enrichWithParent(issues: BdIssue[]): BdIssue[] {
  const titleById = new Map<string, string>();
  for (const issue of issues) titleById.set(issue.id, issue.title);

  const dottedParent = (id: string): string | undefined => {
    const lastDot = id.lastIndexOf('.');
    if (lastDot === -1) return undefined;
    return /^\d+$/.test(id.slice(lastDot + 1)) ? id.slice(0, lastDot) : undefined;
  };

  return issues.map((issue) => {
    const parentId = issue.parent || dottedParent(issue.id);
    if (!parentId) return issue;
    return {
      ...issue,
      parent_id: parentId,
      parent_title: titleById.get(parentId),
    };
  });
}

/**
 * POST /api/issues — Create a BEADS issue via the bd CLI.
 */
router.post('/', async (req: Request, res: Response) => {
  try {
    const workspace = getActiveWorkspace();
    if (!workspace) {
      res.status(404).json({ error: 'No BEADS workspace found' });
      return;
    }

    // Check if bd is available and workspace is initialized
    const health = await bdHealthCheck(workspace.root);
    if (!health.available) {
      res.status(503).json({
        error: 'bd CLI not available',
        message: health.message || 'The bd command could not be found or executed.',
      });
      return;
    }
    if (!health.initialized) {
      res.status(422).json({
        error: 'Workspace not initialized',
        message: health.message || 'The BEADS workspace is not fully initialized.',
      });
      return;
    }

    const body = req.body as Partial<IssueCreateRequest>;

    if (!body.title || typeof body.title !== 'string') {
      res.status(400).json({ error: 'Missing or invalid "title" field' });
      return;
    }

    // Build labels: start with user-provided. Only `has-screenshot` is auto-injected
    // because it's deterministic from the upload action; `agent-ready` is no longer
    // auto-set (it was tied to the deleted verification-checkboxes UI from d960).
    const labels = [...(body.labels || [])];
    if (body.hasScreenshot && !labels.includes('has-screenshot')) {
      labels.push('has-screenshot');
    }

    const title = body.title.trim();
    const related = Array.isArray(body.related)
      ? body.related.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
      : [];
    // Optional explicit ID — pass through to `bd create --id`. A collision or
    // malformed id makes bd error, which bdCreate surfaces as a thrown Error
    // and the catch below maps to HTTP 500.
    const explicitId =
      typeof body.id === 'string' && body.id.trim().length > 0 ? body.id.trim() : undefined;
    const beadId = await bdCreate(
      {
        title,
        id: explicitId,
        description: body.description,
        type: body.type,
        priority: body.priority,
        labels: labels.length > 0 ? labels : undefined,
        acceptance_criteria: body.acceptance_criteria,
        notes: body.notes,
        design: body.design,
        parent: body.parent,
        deps: related.length > 0 ? related.map((id) => `related:${id}`) : undefined,
      },
      workspace.root,
    );

    // bd CLI's `bd create` has no --status flag; default
    // is 'open'. If the client requested a non-default status, follow up
    // with `bd update --status <s>` so the new bead lands in the requested
    // state. Failure here doesn't roll back the create — the bead exists
    // either way.
    const requestedStatus = (body as { status?: string }).status;
    if (requestedStatus && typeof requestedStatus === 'string' && requestedStatus !== 'open') {
      try {
        await bdUpdate(beadId, { status: requestedStatus }, workspace.root);
      } catch {
        /* best-effort */
      }
    }

    invalidateIssuesCache(workspace.root);
    broadcastBeadUpdate();
    res.json({ id: beadId, title, success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to create issue', message });
  }
});

/**
 * GET /api/issues/recent — List recent BEADS issues.
 */
router.get('/recent', async (req: Request, res: Response) => {
  try {
    const workspace = getActiveWorkspace();
    if (!workspace) {
      res.status(404).json({ error: 'No BEADS workspace found', issues: [] });
      return;
    }

    if (await respondIfBdUnhealthy(res, workspace.root)) return;

    // Ensure Dolt is running for this workspace
    await ensureDoltForWorkspace(workspace.root);

    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const issues = await bdListRecent(limit, workspace.root);
    res.json({ issues: enrichWithParent(issues) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to list issues', message, issues: [] });
  }
});

/**
 * GET /api/issues/stream — SSE endpoint for real-time bead updates.
 * Falls back gracefully if the beads daemon is not running.
 */
router.get('/stream', (req: Request, res: Response) => {
  const workspace = getActiveWorkspace();
  if (!workspace) {
    res.status(404).json({ error: 'No active workspace' });
    return;
  }

  // Set SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  // Send initial connection event
  res.write('event: connected\ndata: {}\n\n');

  let cleanup: (() => void) | null = null;

  try {
    // Try daemon-based mutation watching first
    cleanup = watchBeadMutations((event) => {
      try {
        res.write(`event: bead-update\ndata: ${JSON.stringify(event)}\n\n`);
      } catch {
        // Client disconnected
      }
    }, workspace.root);
  } catch {
    // Daemon not running — fall back to onChange polling
    try {
      subscribeToChanges(workspace.root, () => {
        try {
          res.write(`event: bead-update\ndata: {"type":"change"}\n\n`);
        } catch {
          // Client disconnected
        }
      })
        .then((unsub) => {
          cleanup = unsub;
        })
        .catch(() => {
          // SDK unavailable entirely — signal fallback to client-side polling
          res.write('event: stream-error\ndata: {}\n\n');
          res.end();
        });
    } catch {
      res.write('event: stream-error\ndata: {}\n\n');
      res.end();
      return;
    }
  }

  const unregister = registerSseClient(res);

  // Clean up on client disconnect
  req.on('close', () => {
    cleanup?.();
    unregister();
  });
});

/**
 * GET /api/issues/all — List ALL BEADS issues (no limit).
 */
router.get('/all', async (req: Request, res: Response) => {
  try {
    const workspace = getActiveWorkspace();
    if (!workspace) {
      res.status(404).json({ error: 'No BEADS workspace found', issues: [] });
      return;
    }

    if (await respondIfBdUnhealthy(res, workspace.root)) return;

    // Ensure Dolt is running for this workspace
    await ensureDoltForWorkspace(workspace.root);

    // Served from the stale-while-revalidate cache (lo-6ct5): a warm read is
    // sub-millisecond. The slow `bd list --json --all` runs at most once per
    // TTL window, in the background, and never blocks this response.
    const issues = await getAllIssuesCached(workspace.root);
    res.json({ issues: enrichWithParent(issues) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to list issues', message, issues: [] });
  }
});

/**
 * POST /api/issues/:id/export — Generate self-contained HTML export for a bead.
 */
router.post('/:id/export', async (req: Request, res: Response) => {
  try {
    const workspace = getActiveWorkspace();
    if (!workspace) {
      res.status(404).json({ error: 'No BEADS workspace found' });
      return;
    }

    const id = req.params.id as string;
    const bead = await bdShowJson(id, workspace.root);

    // Extract all image paths from description
    const imagePaths = extractAllImageUrls(bead.description || '');
    const images: ExportImage[] = [];

    for (const imgPath of imagePaths) {
      const fullPath = join(workspace.root, imgPath);
      try {
        const data = readFileSync(fullPath);
        const ext =
          imgPath.toLowerCase().endsWith('.jpg') || imgPath.toLowerCase().endsWith('.jpeg')
            ? ('image/jpeg' as const)
            : ('image/png' as const);
        images.push({
          filename: imgPath.split('/').pop() || imgPath,
          base64: data.toString('base64'),
          mimeType: ext,
        });
      } catch {
        // Image file not found on disk — skip it
      }
    }

    const html = generateExportHtml(bead, images);

    // Write to exports/ directory
    const exportsDir = join(workspace.root, 'exports');
    if (!existsSync(exportsDir)) mkdirSync(exportsDir, { recursive: true });

    const slug = bead.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 80)
      .replace(/-$/, '');
    const filename = `${id}-${slug}.html`;
    const exportPath = join(exportsDir, filename);
    writeFileSync(exportPath, html, 'utf-8');

    res.json({ filename, exportPath, previewUrl: `/api/exports/${filename}` });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (isBeadNotFoundError(message)) {
      res.status(404).json({ error: 'Bead not found', message });
      return;
    }
    res.status(500).json({ error: 'Export failed', message });
  }
});

/**
 * GET /api/issues/:id — Get full bead details.
 */
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const workspace = getActiveWorkspace();
    if (!workspace) {
      res.status(404).json({ error: 'No BEADS workspace found' });
      return;
    }

    const id = req.params.id as string;
    const bead = await bdShowJson(id, workspace.root);
    const childIssues = await bdChildren(id, workspace.root);

    // Find parent edge in dependencies (dependency_type === 'parent-child')
    let parent:
      | { id: string; title: string; status: string; priority: number; issue_type: string }
      | undefined;
    if (bead.dependencies) {
      for (const dep of bead.dependencies) {
        if (dep.dependency_type === 'parent-child' && dep.id !== id) {
          parent = {
            id: dep.id,
            title: dep.title,
            status: dep.status,
            priority: dep.priority,
            issue_type: dep.issue_type,
          };
          break;
        }
      }
    }

    const children = childIssues.map((c) => ({
      id: c.id,
      title: c.title,
      status: c.status,
      priority: Number(c.priority),
      issue_type: c.type,
    }));

    res.json({
      ...bead,
      parent,
      children: children.length ? children : undefined,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (isBeadNotFoundError(message)) {
      res.status(404).json({ error: 'Bead not found', message });
      return;
    }
    res.status(503).json({ error: 'Failed to fetch bead', message });
  }
});

/**
 * PUT /api/issues/:id — Update bead fields (partial update).
 */
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const workspace = getActiveWorkspace();
    if (!workspace) {
      res.status(404).json({ error: 'No BEADS workspace found' });
      return;
    }

    const id = req.params.id as string;
    const body = req.body as Record<string, unknown>;

    // Only pass fields that are present in the request body
    const fields: Record<string, unknown> = {};
    if ('title' in body && typeof body.title === 'string') fields.title = body.title;
    if ('description' in body && typeof body.description === 'string')
      fields.description = body.description;
    if ('priority' in body && typeof body.priority === 'number') fields.priority = body.priority;
    if ('status' in body && typeof body.status === 'string') fields.status = body.status;
    if ('labels' in body && Array.isArray(body.labels)) fields.labels = body.labels;
    if ('type' in body && typeof body.type === 'string') fields.type = body.type;
    if ('acceptance_criteria' in body && typeof body.acceptance_criteria === 'string') {
      fields.acceptance_criteria = body.acceptance_criteria;
    }
    if ('notes' in body && typeof body.notes === 'string') fields.notes = body.notes;
    // Adds to existing notes instead of replacing them (lo-uoxg).
    if ('append_notes' in body && typeof body.append_notes === 'string') {
      fields.append_notes = body.append_notes;
    }
    if ('design' in body && typeof body.design === 'string') fields.design = body.design;
    if ('parent' in body && typeof body.parent === 'string') fields.parent = body.parent;

    // 'related' is not a single bd update flag — translate to one bd dep add per item
    const related = Array.isArray(body.related)
      ? (body.related as unknown[]).filter(
          (r): r is string => typeof r === 'string' && r.trim().length > 0,
        )
      : [];

    // Related links the editor removed: one bd dep remove each (lo-belz).
    const relatedRemove = Array.isArray(body.related_remove)
      ? (body.related_remove as unknown[]).filter(
          (r): r is string => typeof r === 'string' && r.trim().length > 0,
        )
      : [];

    if (Object.keys(fields).length === 0 && related.length === 0 && relatedRemove.length === 0) {
      res.status(400).json({ error: 'No valid fields provided for update' });
      return;
    }

    if (Object.keys(fields).length > 0) {
      try {
        await bdUpdate(id, fields, workspace.root);
      } catch (err) {
        // Making a bead the child of one it is "related" to: bd wants the related
        // link removed first. Convert it: the parent-child link replaces it (lo-belz).
        const msg = err instanceof Error ? err.message : '';
        if (typeof fields.parent !== 'string' || !isRelatedBlocksParentError(msg)) throw err;
        await bdRemoveDep(id, fields.parent, workspace.root);
        await bdUpdate(id, fields, workspace.root);
      }
    }
    for (const otherId of relatedRemove) {
      await bdRemoveDep(id, otherId, workspace.root);
    }
    for (const otherId of related) {
      await bdAddDep(id, otherId, 'related', workspace.root);
    }

    invalidateIssuesCache(workspace.root);
    broadcastBeadUpdate();
    res.json({ id, success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (isBeadNotFoundError(message)) {
      res.status(404).json({ error: 'Bead not found', message });
      return;
    }
    res.status(500).json({ error: 'Failed to update bead', message });
  }
});

/**
 * DELETE /api/issues/:id — Delete a BEADS issue (for undo).
 */
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const workspace = getActiveWorkspace();
    if (!workspace) {
      res.status(404).json({ error: 'No BEADS workspace found' });
      return;
    }

    const id = req.params.id as string;
    if (!isValidBeadId(id)) {
      res.status(400).json({ error: 'Invalid bead ID format' });
      return;
    }

    await bdDelete(id, workspace.root);
    invalidateIssuesCache(workspace.root);
    broadcastBeadUpdate();
    res.json({ success: true, id });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (isBeadNotFoundError(message)) {
      res.status(404).json({ error: 'Bead not found', message });
      return;
    }
    res.status(500).json({ error: 'Failed to delete issue', message });
  }
});

/**
 * POST /api/issues/:id/move — Move a bead to a different workspace.
 *
 * Body: { to_path: string }  — the absolute path of the target workspace.
 *
 * bdMove() copies the bead into the target and closes the source with a
 * "Moved to <new id>" reason (lo-mu73: bd 1.0.3 has no `bd move`). Comments
 * and history are not transferred. 404 for a missing bead or a target that
 * is not a beads workspace.
 */
router.post('/:id/move', async (req: Request, res: Response) => {
  try {
    const workspace = getActiveWorkspace();
    if (!workspace) {
      res.status(404).json({ error: 'No BEADS workspace found' });
      return;
    }

    const id = req.params.id as string;
    if (!isValidBeadId(id)) {
      res.status(400).json({ error: 'Invalid bead ID format' });
      return;
    }

    const body = req.body as { to_path?: unknown };
    const targetPath = typeof body.to_path === 'string' ? body.to_path.trim() : '';
    if (!targetPath) {
      res.status(400).json({ error: 'Missing or invalid "to_path" field' });
      return;
    }
    if (resolve(targetPath) === resolve(workspace.root)) {
      res.status(400).json({ error: 'Target workspace is the same as the source workspace' });
      return;
    }

    const targetRoot = resolve(targetPath);
    const newId = await bdMove(id, workspace.root, targetRoot);
    // A move touches two workspaces: the source loses a bead, the target
    // gains one — invalidate both caches.
    invalidateIssuesCache(workspace.root);
    invalidateIssuesCache(targetRoot);
    broadcastBeadUpdate();
    res.json({
      success: true,
      source_id: id,
      new_id: newId,
      // The target workspace's folder name (shown in the UI's "Moved to" toast).
      target_rig: basename(targetRoot),
      target_path: targetRoot,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (err instanceof MoveTargetNotFoundError) {
      res.status(404).json({ error: 'Target workspace not found', message });
      return;
    }
    if (isBeadNotFoundError(message)) {
      res.status(404).json({ error: 'Bead not found', message });
      return;
    }
    res.status(500).json({ error: 'Failed to move bead', message });
  }
});

export default router;
