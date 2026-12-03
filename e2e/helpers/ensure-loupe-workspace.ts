import type { Page } from '@playwright/test';
import { LIST_VISIBLE_TIMEOUT } from './wait-for-bead';
import { TEST_WORKSPACE } from './test-workspace';

const SERVER_PORT = Number(process.env.PORT || 3013);

/** Switch the test API server back to the suite's own `loupe` workspace (idempotent, lo-od5g). */
export async function ensureLoupeWorkspace(): Promise<void> {
  await fetch(`http://127.0.0.1:${SERVER_PORT}/api/workspace/switch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: TEST_WORKSPACE }),
  });
}

/** Goto home and wait until the active workspace row shows the project name. */
export async function gotoWithLoupeWorkspace(page: Page): Promise<void> {
  await ensureLoupeWorkspace();
  // Listen BEFORE navigating: the list response can land while goto is still
  // resolving, and a listener added after it would wait for one that never
  // comes (lo-p8y5). The budget is the suite's page-load budget.
  const listLoaded = page.waitForResponse(
    (resp) => resp.url().includes('/api/workspace/list') && resp.ok(),
    { timeout: LIST_VISIBLE_TIMEOUT },
  );
  await page.goto('/');
  await listLoaded;
  const activeWs = page.getByTestId('active-workspace');
  await activeWs.scrollIntoViewIfNeeded();
  await activeWs.waitFor({ state: 'visible', timeout: LIST_VISIBLE_TIMEOUT });
}
