import { test, expect } from '../fixtures';
import { copyFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { teardownAltWorkspace } from '../helpers/alt-workspace';
import { ensureLoupeWorkspace } from '../helpers/ensure-loupe-workspace';
import { ALT_WS_ROOT } from '../helpers/setup-test-dolt';

/**
 * lo-sy32 — DELETE /api/issues/:id and POST /:id/move validated ids with
 * /^\w+-[a-z0-9]+$/, which rejected every hyphenated prefix (all of the public
 * demo seed: still-here-…) and every dotted child id (…-lun.3). This lays the
 * public demo seed out as a fresh clone (the lo-lxqu path), then deletes a
 * hyphen-prefix bead and a child bead through the editor, and checks that a
 * delete that fails leaves the bead showing in the editor.
 */
const API = `http://127.0.0.1:${Number(process.env.PORT || 3013)}`;
const PUB = join(__dirname, '..', '..', 'docs', 'demo-seed', 'public');

async function status(path: string, init?: RequestInit): Promise<number> {
  const r = await fetch(`${API}${path}`, { ...init, signal: AbortSignal.timeout(90_000) });
  return r.status;
}

async function openBead(page: Page, id: string, title: string): Promise<void> {
  const row = page.getByTestId(`issue-${id}`);
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await expect(page.getByTestId('bead-editor-title')).toHaveValue(title, { timeout: 15_000 });
}

async function deleteOpenBead(page: Page): Promise<void> {
  await page.getByTestId('bead-editor-delete').click();
  await page.getByTestId('bead-editor-delete-confirm-btn').click();
}

test.describe('Delete and Move accept hyphenated prefixes and child ids [lo-sy32]', () => {
  test.describe.configure({ timeout: 180_000 });

  test.afterAll(async () => {
    await ensureLoupeWorkspace().catch(() => undefined);
    await teardownAltWorkspace();
  });

  test('deletes still-here-int and still-here-lun.3 from the editor; a failed delete keeps the bead showing', async ({
    page,
  }) => {
    const dir = join(ALT_WS_ROOT, `sy32-${Date.now()}`, 'e2e-sy32ws');
    mkdirSync(join(dir, '.beads'), { recursive: true });
    copyFileSync(join(PUB, 'beads', 'issues.jsonl'), join(dir, '.beads', 'issues.jsonl'));
    copyFileSync(join(PUB, 'beads', 'config.yaml'), join(dir, '.beads', 'config.yaml'));
    copyFileSync(join(PUB, 'beads', 'gitignore'), join(dir, '.beads', '.gitignore'));
    execFileSync('git', ['init', '-q', dir]);

    try {
      const sw = await status('/api/workspace/switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: dir }),
      });
      expect(sw).toBe(200);

      // API: the validator lets every real id through (a bad target is a 404, not a 400)
      // and still refuses things that are not ids.
      const move = (id: string) =>
        status(`/api/issues/${encodeURIComponent(id)}/move`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ to_path: '/tmp/lo-sy32-no-such-workspace' }),
        });
      expect(await move('still-here-chk')).toBe(404);
      expect(await move('still-here-lun.2')).toBe(404);
      expect(await move('--all')).toBe(400);
      expect(await status('/api/issues/--all', { method: 'DELETE' })).toBe(400);

      await page.goto('/');
      await expect(page.getByTestId('active-workspace')).toContainText('e2e-sy32ws', {
        timeout: 20_000,
      });

      // 1. Hyphenated prefix.
      await openBead(page, 'still-here-int', 'Remove the intern from the leadership page');
      await deleteOpenBead(page);
      await expect(page.getByTestId('issue-still-here-int')).toHaveCount(0, { timeout: 20_000 });
      await expect(page.getByTestId('bead-delete-error-toast')).toHaveCount(0);
      await expect.poll(() => status('/api/issues/still-here-int'), { timeout: 20_000 }).toBe(404);

      // 2. Dotted child id.
      const childTitle = await (async () => {
        const r = await fetch(`${API}/api/issues/still-here-lun.3`);
        expect(r.status).toBe(200);
        return ((await r.json()) as { title: string }).title;
      })();
      await openBead(page, 'still-here-lun.3', childTitle);
      await deleteOpenBead(page);
      await expect(page.getByTestId('issue-still-here-lun.3')).toHaveCount(0, { timeout: 20_000 });
      await expect(page.getByTestId('bead-delete-error-toast')).toHaveCount(0);
      await expect
        .poll(() => status('/api/issues/still-here-lun.3'), { timeout: 20_000 })
        .toBe(404);

      // 3. A delete the server refuses puts the bead back in the editor, not a blank form.
      await page.route('**/api/issues/still-here-chk', (route) =>
        route.request().method() === 'DELETE'
          ? route.fulfill({
              status: 500,
              json: { error: 'Failed to delete issue', message: 'boom' },
            })
          : route.fallback(),
      );
      const chkTitle = await (async () => {
        const r = await fetch(`${API}/api/issues/still-here-chk`);
        return ((await r.json()) as { title: string }).title;
      })();
      await openBead(page, 'still-here-chk', chkTitle);
      await deleteOpenBead(page);
      await expect(page.getByTestId('bead-delete-error-toast')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId('bead-editor-title')).toHaveValue(chkTitle, {
        timeout: 15_000,
      });
      await expect(page.getByTestId('issue-still-here-chk')).toBeVisible();
      expect(await status('/api/issues/still-here-chk')).toBe(200);
    } finally {
      await ensureLoupeWorkspace();
    }
  });
});
