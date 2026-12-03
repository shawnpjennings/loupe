import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useClipboardPaste } from '../src/hooks/useClipboardPaste';

// Minimal 1x1 PNG as base64
const TINY_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';

describe('useClipboardPaste', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls handler with data URL when image/png is pasted', async () => {
    const handler = vi.fn();
    renderHook(() => useClipboardPaste(handler));

    // Create a mock PNG blob
    const blob = new Blob([Uint8Array.from(atob(TINY_PNG), (c) => c.charCodeAt(0))], {
      type: 'image/png',
    });

    // Create mock paste event (ClipboardEvent not available in jsdom)
    const event = new Event('paste', { bubbles: true });
    Object.defineProperty(event, 'clipboardData', {
      value: {
        items: [
          {
            type: 'image/png',
            getAsFile: () => blob,
          },
        ],
      },
    });

    document.dispatchEvent(event);

    // Wait for FileReader async operation
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(handler).toHaveBeenCalledOnce();
    expect(handler.mock.calls[0][0]).toMatch(/^data:image\/png;base64,/);
  });

  it('ignores paste events without image data', () => {
    const handler = vi.fn();
    renderHook(() => useClipboardPaste(handler));

    const event = new Event('paste', { bubbles: true });
    Object.defineProperty(event, 'clipboardData', {
      value: {
        items: [
          {
            type: 'text/plain',
            getAsFile: () => null,
          },
        ],
      },
    });

    document.dispatchEvent(event);
    expect(handler).not.toHaveBeenCalled();
  });

  it('handles loupe:test:paste custom event for Playwright', () => {
    const handler = vi.fn();
    renderHook(() => useClipboardPaste(handler));

    const event = new CustomEvent('loupe:test:paste', {
      detail: { base64: TINY_PNG },
    });
    window.dispatchEvent(event);

    expect(handler).toHaveBeenCalledOnce();
    expect(handler.mock.calls[0][0]).toBe(`data:image/png;base64,${TINY_PNG}`);
  });

  it('cleans up event listeners on unmount', () => {
    const handler = vi.fn();
    const { unmount } = renderHook(() => useClipboardPaste(handler));

    unmount();

    const event = new CustomEvent('loupe:test:paste', {
      detail: { base64: TINY_PNG },
    });
    window.dispatchEvent(event);

    expect(handler).not.toHaveBeenCalled();
  });
});
