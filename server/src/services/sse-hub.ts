import type { Response } from 'express';

/** Active SSE stream responses subscribed to bead-update broadcasts. */
const clients = new Set<Response>();

/** Register an open SSE response; returns cleanup for client disconnect. */
export function registerSseClient(res: Response): () => void {
  clients.add(res);
  return () => {
    clients.delete(res);
  };
}

/** Notify all connected browsers that the issue list may have changed. */
export function broadcastBeadUpdate(): void {
  const payload = 'event: bead-update\ndata: {"type":"change"}\n\n';
  for (const res of clients) {
    try {
      res.write(payload);
    } catch {
      clients.delete(res);
    }
  }
}

/**
 * Push an ingested image (e.g. from Flameshot via POST /api/canvas/ingest)
 * straight onto every connected browser's canvas. `dataUrl` is a complete
 * `data:image/...;base64,...` string; JSON.stringify keeps the SSE frame to a
 * single `data:` line (base64 carries no newlines).
 */
export function broadcastCanvasImage(dataUrl: string): void {
  const payload = `event: canvas-image\ndata: ${JSON.stringify({ dataUrl })}\n\n`;
  for (const res of clients) {
    try {
      res.write(payload);
    } catch {
      clients.delete(res);
    }
  }
}
