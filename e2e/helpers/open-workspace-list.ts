import { expect, type Page } from '@playwright/test';

/**
 * The workspace selector lives in the app header as a dropdown (lo-2yj6):
 * Setup / Scan / Browse, the workspace list, and their forms all sit in the
 * menu under the active-workspace button. Open it (idempotent).
 */
export async function openWorkspaceMenu(page: Page): Promise<void> {
  const menu = page.getByTestId('workspace-menu');
  if (await menu.isVisible().catch(() => false)) return;
  const trigger = page
    .getByTestId('active-workspace')
    .or(page.getByTestId('workspace-menu-toggle'));
  await expect(trigger).toBeVisible({ timeout: 10_000 });
  await trigger.click();
  await expect(menu).toBeVisible({ timeout: 5_000 });
}

/** Open the header menu and wait for the workspace list (needs >1 workspace). */
export async function openWorkspaceList(page: Page): Promise<void> {
  await openWorkspaceMenu(page);
  await expect(page.getByTestId('workspace-list')).toBeVisible({ timeout: 5_000 });
}
