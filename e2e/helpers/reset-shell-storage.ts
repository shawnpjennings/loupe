import type { Page } from '@playwright/test';

/** Clear persisted shell/kanban UI state so each test starts from defaults. */
export async function resetShellStorage(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.removeItem('loupe-panel-layout-v1');
    localStorage.removeItem('loupe-panel-layout-v3');
    localStorage.removeItem('loupe-panel-visibility-v1');
    // lo-41lp: views + mix + what's on screen live under one key.
    localStorage.removeItem('loupe-views-v1');
    localStorage.removeItem('loupe-kanban-filters');
    localStorage.removeItem('loupe-issue-filters');
    localStorage.removeItem('loupe-kanban-collapsed');
  });
}
