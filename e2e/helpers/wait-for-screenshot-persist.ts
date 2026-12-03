import { expect, type Page } from '@playwright/test';
import { bdShowJson } from './bd-helpers';

const IMAGE_MARKDOWN = /!\[[^\]]*\]\(docs\/ticket_images\/[^)]+\)/;

/**
 * Wait until a screenshot upload has fully persisted to the bead description.
 * Under full-suite load the bd CLI round-trip can exceed 8s; polling the server
 * is more reliable than waiting for the auto-clearing toast.
 */
export async function waitForScreenshotPersisted(
  page: Page,
  beadId: string,
  workspaceRoot: string,
  options?: { timeout?: number },
): Promise<void> {
  const timeout = options?.timeout ?? 30_000;

  await expect(page.getByTestId('bead-editor-screenshot-0')).toBeVisible({ timeout: 10_000 });

  await expect
    .poll(
      async () => {
        const bead = await bdShowJson(beadId, workspaceRoot);
        return String(bead.description ?? '');
      },
      { timeout, intervals: [250, 500, 1000] },
    )
    .toMatch(IMAGE_MARKDOWN);

  await expect(page.getByTestId('bead-editor-upload-screenshot')).not.toHaveText('Uploading...', {
    timeout,
  });
}
