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

test.describe('HTML Export', () => {
  let testBeadId: string;
  let exportFilename: string;

  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
    // Delete the exact export file this run created (lo-8vlv — leaking it
    // trips the lo-rh9n hygiene spec and violates the test-cleanup rule).
    if (exportFilename) {
      const p = join(WORKSPACE_ROOT, 'exports', exportFilename);
      if (existsSync(p)) {
        try {
          unlinkSync(p);
        } catch {
          /* best effort */
        }
      }
    }
  });

  test('export via API returns valid response', async () => {
    testBeadId = await createTestBead('Export Test Bead');

    const resp = await fetch(`${BASE_URL}/api/issues/${testBeadId}/export`, { method: 'POST' });
    expect(resp.status).toBe(200);

    const body = await resp.json();
    expect(body.filename).toMatch(/\.html$/);
    expect(body.previewUrl).toContain('/api/exports/');
    exportFilename = body.filename;
  });

  test('export file is valid self-contained HTML', async () => {
    if (!exportFilename) test.skip();

    const resp = await fetch(`${BASE_URL}/api/exports/${exportFilename}`);
    expect(resp.status).toBe(200);
    expect(resp.headers.get('content-type')).toContain('text/html');

    const html = await resp.text();
    expect(html).toMatch(/^<!DOCTYPE html>/);

    // Self-contained: no external URLs
    expect(html).not.toMatch(/src="https?:\/\//);
    expect(html).not.toMatch(/href="https?:\/\//);
    expect(html).not.toMatch(/<script src=/);
  });

  test('export contains bead data', async () => {
    if (!exportFilename) test.skip();

    const resp = await fetch(`${BASE_URL}/api/exports/${exportFilename}`);
    const html = await resp.text();

    expect(html).toContain('Export Test Bead');
    expect(html).toContain(testBeadId);
  });

  test('export security: path traversal returns 403', async ({ request }) => {
    const resp = await request.get(`${BASE_URL}/api/exports/..%2F..%2F..%2Fetc%2Fpasswd`);
    expect(resp.status()).toBe(403);
  });

  test('bead opens in inspector after sidebar click (export via API above)', async ({ page }) => {
    const beadId = await createTestBead('Inspector Export Test');

    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    const issueRow = page.getByTestId(`issue-${beadId}`);
    try {
      await expect(issueRow).toBeVisible({ timeout: 18000 });
    } catch {
      await page.reload();
      await page.waitForLoadState('domcontentloaded');
      await expect(issueRow).toBeVisible({ timeout: 18000 });
    }

    await issueRow.click();
    await expect(page.getByTestId('bead-editor-title')).toHaveValue('Inspector Export Test', {
      timeout: 15_000,
    });

    await page.getByTestId('bead-editor-back').click();
    await expect(page.getByTestId('bead-editor-title')).not.toBeVisible();
  });
});
