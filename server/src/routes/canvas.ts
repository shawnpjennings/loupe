import { Router, raw, type Request, type Response } from 'express';
import { broadcastCanvasImage } from '../services/sse-hub.js';

const router = Router();

const MAX_BYTES = 25 * 1024 * 1024; // 25 MB — generous for a full-screen PNG.

/** Image type from the first bytes, or null when the body is not an image we know. */
export function sniffImageMime(buf: Buffer): string | null {
  if (
    buf.length >= 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.subarray(0, 6).toString('latin1')))
    return 'image/gif';
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buf.subarray(8, 12).toString('latin1') === 'WEBP'
  )
    return 'image/webp';
  return null;
}

/**
 * POST /api/canvas/ingest — drop an image straight onto every open canvas.
 *
 * Built for Flameshot (or any tool that can pipe an image to a command):
 *   flameshot gui --raw | curl --data-binary @- http://localhost:3002/api/canvas/ingest
 *
 * Accepts either:
 *   - a raw image body (Content-Type image/* or application/octet-stream), or
 *   - a raw PNG/JPEG/GIF/WebP body sent with curl's default
 *     application/x-www-form-urlencoded (`curl --data-binary @-` with no -H):
 *     accepted only when the bytes sniff as an image (lo-47mu), or
 *   - JSON `{ "data": "<base64 or data URL>" }`.
 * The image is broadcast over the existing SSE hub as a `canvas-image` event;
 * nothing is written to disk (the user decides whether to save it as a bead).
 */
router.post(
  '/ingest',
  raw({
    type: ['image/*', 'application/octet-stream', 'application/x-www-form-urlencoded'],
    limit: MAX_BYTES,
  }),
  (req: Request, res: Response) => {
    let dataUrl: string | null = null;
    let bytes = 0;

    if (Buffer.isBuffer(req.body) && req.body.length > 0) {
      const contentType = req.headers['content-type'] ?? 'image/png';
      const sniffed = sniffImageMime(req.body);
      const declared = contentType.startsWith('image/') ? contentType.split(';')[0] : null;
      // A form-encoded body is only an image if its bytes say so.
      const mime = contentType.startsWith('application/x-www-form-urlencoded')
        ? sniffed
        : (declared ?? sniffed ?? 'image/png');
      if (mime) {
        bytes = req.body.length;
        dataUrl = `data:${mime};base64,${req.body.toString('base64')}`;
      }
    } else {
      const body = req.body as { data?: unknown } | undefined;
      if (body && typeof body.data === 'string' && body.data.length > 0) {
        const provided = body.data;
        dataUrl = provided.startsWith('data:') ? provided : `data:image/png;base64,${provided}`;
        bytes = provided.length;
      }
    }

    if (!dataUrl) {
      res.status(400).json({
        error:
          'No image payload. Send a raw image body (image/* or application/octet-stream) or JSON { "data": "<base64 or data URL>" }.',
      });
      return;
    }

    broadcastCanvasImage(dataUrl);
    res.json({ ok: true, bytes });
  },
);

export default router;
