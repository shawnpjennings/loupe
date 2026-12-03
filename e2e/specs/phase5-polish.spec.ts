import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { existsSync, unlinkSync } from 'node:fs';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

const createdBeadIds: string[] = [];
// Exact export files created by this run — deleted in afterAll (lo-8vlv).
const createdExportFiles: string[] = [];

async function createTestBead(title: string, description?: string): Promise<string> {
  const resp = await fetch(`${BASE_URL}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      type: 'bug',
      priority: 1,
      description:
        description || '## Steps\n1. Open app\n\n## AC\n- [ ] Bug fixed\n- [x] Tests pass',
    }),
  });
  const body = await resp.json();
  createdBeadIds.push(body.id);
  return body.id;
}

test.describe('Phase 5 — Polish', () => {
  test.afterAll(async () => {
    for (const f of createdExportFiles) {
      const p = join(WORKSPACE_ROOT, 'exports', f);
      if (existsSync(p)) {
        try {
          unlinkSync(p);
        } catch {
          /* best effort */
        }
      }
    }
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  test('kanban cards use screenshot hero placeholder', async ({ page }) => {
    const beadId = await createTestBead('Phase5 Kanban Hero Test');

    await page.goto('/kanban');
    await page.waitForLoadState('domcontentloaded');

    const card = page.getByTestId(`kanban-card-${beadId}`);
    await expect(card).toBeVisible({ timeout: 20000 });

    await page.getByTestId('kanban-toggle-thumbnails').click();

    const placeholder = card.getByTestId('card-placeholder');
    await expect(placeholder).toBeVisible();
    await expect(placeholder).toHaveClass(/h-16/);
  });

  test('kanban columns use line-style headers', async ({ page }) => {
    await page.goto('/kanban');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByTestId('kanban-col-head-open')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('kanban-columns')).toBeVisible();
  });

  test('copy agent context button copies formatted bead text', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    const beadId = await createTestBead('Phase5 Agent Context Test');

    await page.goto('/kanban');
    await page.waitForLoadState('domcontentloaded');

    const card = page.getByTestId(`kanban-card-${beadId}`);
    await expect(card).toBeVisible({ timeout: 20000 });
    await card.click();

    const copyBtn = page.getByTestId('bead-editor-copy-agent-context');
    await expect(copyBtn).toBeVisible({ timeout: 15000 });
    await copyBtn.click();
    await expect(copyBtn).toHaveText(/copied/i, { timeout: 5000 });

    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toContain(beadId);
    expect(clipboard).toContain('Loupe Agent Context');
    expect(clipboard).toContain('bd show');
  });

  test('HTML export uses chalkboard theme (no legacy amber)', async () => {
    const beadId = await createTestBead('Phase5 Export Theme Test');

    const resp = await fetch(`${BASE_URL}/api/issues/${beadId}/export`, { method: 'POST' });
    expect(resp.status).toBe(200);

    const { filename } = await resp.json();
    createdExportFiles.push(filename);
    const htmlResp = await fetch(`${BASE_URL}/api/exports/${filename}`);
    const html = await htmlResp.text();

    expect(html).toContain('background: #000000');
    expect(html).not.toContain('#c8a44a');
    expect(html).not.toMatch(/https?:\/\//);
  });
});
