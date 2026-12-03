import { expect, type Page } from '@playwright/test';

/** Open a bead in the Bead Detail inspector panel (4-panel shell). */
export async function openBeadEditor(page: Page, beadId: string): Promise<void> {
  const row = page.getByTestId(`issue-${beadId}`);
  await expect(row).toBeVisible({ timeout: 18_000 });
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await expect(page.getByTestId('bead-editor')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('bead-editor-title')).toBeVisible({ timeout: 15_000 });
  // Title populates once the bead fetch completes.
  await expect(page.getByTestId('bead-editor-title')).not.toHaveValue('', { timeout: 15_000 });
}
