import { expect, type Page } from '@playwright/test';

/**
 * How long to wait for the bead list to paint at all.
 *
 * This is a first-paint budget, not a "row appeared" budget. It was 10s, which
 * was fine when the workspace was smaller: measured 2026-08-06, /api/issues/all
 * takes 1.3–1.7s and returns ~263KB for ~299 beads, and the shell issues it more
 * than once per load alongside /api/workspace — so first paint routinely lands
 * near, and sometimes past, 10s. The list itself is correct, just slow; the
 * underlying latency is tracked in lo-6fx0 (do not "fix" it by growing this
 * number further). See lo-w086. (lo-w086)
 */
export const LIST_VISIBLE_TIMEOUT = 30_000;

/**
 * Budget for the SAME wait when it runs inside the retry loop below.
 *
 * Deliberately kept tight. Inside `toPass` a slow paint is not fatal — it just
 * throws and the loop reloads and tries again — so a large budget here only
 * burns the caller's 60s test budget in one or two attempts instead of several.
 * Raising this to 30s made lo-hhm1 time out (verified 2026-08-06). (lo-w086)
 */
const LIST_VISIBLE_RETRY_TIMEOUT = 10_000;

/**
 * Wait for a bead row to appear in the sidebar. Reloads between attempts to
 * absorb Dolt write→read lag and stale /api/issues/all cache snapshots when
 * beads were created outside the API (e.g. bd CLI).
 */
export async function waitForBeadRow(
  page: Page,
  beadId: string,
  options?: { timeout?: number; listTimeout?: number },
): Promise<void> {
  const timeout = options?.timeout ?? 60_000;
  // Note this first wait sits OUTSIDE the retry loop below, so a tight budget
  // here fails the whole helper with no retry at all — that was lo-w086.
  const listTimeout = options?.listTimeout ?? LIST_VISIBLE_TIMEOUT;
  const row = page.getByTestId(`issue-${beadId}`);

  await page.getByTestId('recent-issues').waitFor({ state: 'visible', timeout: listTimeout });

  await expect(async () => {
    if (!(await row.isVisible())) {
      await page.reload();
      await page
        .getByTestId('recent-issues')
        .waitFor({ state: 'visible', timeout: LIST_VISIBLE_RETRY_TIMEOUT });
    }
    await expect(row).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout });
}
