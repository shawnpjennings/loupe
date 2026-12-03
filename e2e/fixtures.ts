import { test as base, expect } from '@playwright/test';
import { ensureLoupeWorkspace } from './helpers/ensure-loupe-workspace';

/**
 * Reset persisted UI state before each test so earlier specs cannot leak
 * panel layout, kanban filters, or collapsed columns into later ones.
 * Also restore the loupe workspace so cross-workspace specs cannot pollute later tests.
 */
export const test = base.extend({
  page: async ({ page }, use) => {
    await ensureLoupeWorkspace();
    await page.addInitScript(() => {
      localStorage.removeItem('loupe-panel-layout-v1');
      localStorage.removeItem('loupe-kanban-filters');
      localStorage.removeItem('loupe-kanban-collapsed');
    });
    await use(page);
  },
});

export { expect };
