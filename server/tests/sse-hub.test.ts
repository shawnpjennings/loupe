import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Response } from 'express';
import {
  registerSseClient,
  broadcastBeadUpdate,
  broadcastCanvasImage,
} from '../src/services/sse-hub.js';

/** Minimal fake of the bits of express.Response the hub touches. */
function fakeClient() {
  const writes: string[] = [];
  const res = {
    write: vi.fn((chunk: string) => {
      writes.push(chunk);
      return true;
    }),
  } as unknown as Response;
  return { res, writes };
}

describe('sse-hub', () => {
  beforeEach(() => {
    // Drain any clients left registered by a previous test by forcing their
    // writes to throw, which makes the hub evict them.
    const reaper = {
      write: () => {
        throw new Error('evict');
      },
    } as unknown as Response;
    registerSseClient(reaper);
    broadcastBeadUpdate();
  });

  it('broadcastCanvasImage writes a single-line canvas-image frame with the data URL', () => {
    const { res, writes } = fakeClient();
    registerSseClient(res);

    const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAA';
    broadcastCanvasImage(dataUrl);

    expect(writes).toHaveLength(1);
    const frame = writes[0];
    expect(frame.startsWith('event: canvas-image\ndata: ')).toBe(true);
    expect(frame.endsWith('\n\n')).toBe(true);

    // The data line must be valid JSON carrying the exact URL, and must not
    // contain a stray newline that would corrupt the SSE frame.
    const dataLine = frame.split('\n')[1].replace('data: ', '');
    expect(JSON.parse(dataLine)).toEqual({ dataUrl });
    expect(dataLine.includes('\n')).toBe(false);
  });

  it('evicts a client whose write throws and stops delivering to it', () => {
    const dead = {
      write: vi.fn(() => {
        throw new Error('socket closed');
      }),
    } as unknown as Response;
    registerSseClient(dead);

    broadcastCanvasImage('data:image/png;base64,AAA');
    expect(dead.write).toHaveBeenCalledTimes(1);

    // Second broadcast must not hit the evicted client again.
    broadcastCanvasImage('data:image/png;base64,BBB');
    expect(dead.write).toHaveBeenCalledTimes(1);
  });
});
