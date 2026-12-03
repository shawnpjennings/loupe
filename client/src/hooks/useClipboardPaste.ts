import { useEffect, useCallback, useRef } from 'react';

type PasteHandler = (dataUrl: string) => void;

// Module-level bridge so loupe:test:paste works before React effects run (Playwright).
let testPasteHandler: PasteHandler | null = null;

if (typeof window !== 'undefined') {
  window.addEventListener('loupe:test:paste', (e) => {
    const detail = (e as CustomEvent<{ base64?: string }>).detail;
    if (detail?.base64 && testPasteHandler) {
      testPasteHandler(`data:image/png;base64,${detail.base64}`);
    }
  });
}

/**
 * Hook that listens for clipboard paste events containing images.
 * Extracts image data as a data URL and passes it to the handler.
 *
 * Also listens for a custom 'loupe:test:paste' event for Playwright testing,
 * since browser clipboard API is restricted in automated tests.
 */
export function useClipboardPaste(onPaste: PasteHandler): void {
  const handlePaste = useCallback(
    async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (const item of items) {
        if (item.type === 'image/png' || item.type === 'image/jpeg') {
          e.preventDefault();
          const blob = item.getAsFile();
          if (!blob) continue;

          const dataUrl = await blobToDataUrl(blob);
          onPaste(dataUrl);
          return;
        }
      }
    },
    [onPaste],
  );

  const onPasteRef = useRef(onPaste);
  onPasteRef.current = onPaste;

  useEffect(() => {
    testPasteHandler = (dataUrl) => onPasteRef.current(dataUrl);
    return () => {
      testPasteHandler = null;
    };
  }, []);

  useEffect(() => {
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [handlePaste]);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
