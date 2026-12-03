import type { Page, Response } from '@playwright/test';

/**
 * Resolve when the editor's save request for `beadId` answers. Start it BEFORE
 * clicking Save. Waiting on the response instead of a fixed toast budget keeps
 * save specs stable when the bd/Dolt write is slow under load (lo-00o1).
 */
export function waitForBeadPut(page: Page, beadId: string, timeout = 60_000): Promise<Response> {
  return page.waitForResponse(
    (r) =>
      r.request().method() === 'PUT' &&
      new URL(r.url()).pathname === `/api/issues/${encodeURIComponent(beadId)}`,
    { timeout },
  );
}
