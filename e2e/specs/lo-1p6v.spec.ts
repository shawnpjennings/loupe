import { test, expect } from '../fixtures';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ensureLoupeWorkspace, gotoWithLoupeWorkspace } from '../helpers/ensure-loupe-workspace';
import { openWorkspaceMenu } from '../helpers/open-workspace-list';
import {
  SETUP_TEST_DIR,
  doltServersUnder,
  teardownSetupTestWorkspace,
} from '../helpers/setup-test-dolt';

/**
 * lo-1p6v — the Setup wizard reported "Workspace ready!" but the workspace
 * could not create beads ("Workspace not initialized: issue_prefix is not
 * set"). It decided whether to run `bd init` by trying `bd list`, and on bd
 * 1.0.3 `bd list` (and `bd config set`) in a folder with no bd config exits 0
 * and quietly creates an embedded store, so `bd init --prefix` never ran.
 */
const API = `http://127.0.0.1:${Number(process.env.PORT || 3002)}`;
const PREFIX = 'e2efix';

test.describe('Setup wizard leaves a workspace that can create beads [lo-1p6v]', () => {
  test.describe.configure({ timeout: 120_000 });

  test.afterAll(async () => {
    await ensureLoupeWorkspace().catch(() => undefined);
    await fetch(`${API}/api/workspace/remove`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: SETUP_TEST_DIR }),
    }).catch(() => undefined);
    await teardownSetupTestWorkspace();
  });

  test('wizard on an empty folder, then New Bead saves with the chosen prefix', async ({
    page,
  }) => {
    await teardownSetupTestWorkspace();
    mkdirSync(SETUP_TEST_DIR, { recursive: true });

    await gotoWithLoupeWorkspace(page);
    await openWorkspaceMenu(page);
    await page.getByTestId('setup-toggle').click();
    await expect(page.getByTestId('setup-wizard')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('setup-path-input').fill(SETUP_TEST_DIR);
    await page.getByTestId('setup-prefix-input').fill(`${PREFIX}-`);

    const setupResponse = page.waitForResponse(
      (r) => r.url().includes('/api/workspace/setup') && r.status() === 200,
      { timeout: 90_000 },
    );
    await page.getByTestId('setup-run-btn').click();
    const body = (await (await setupResponse).json()) as { success: boolean };
    expect(body.success).toBe(true);
    await expect(page.getByTestId('setup-result')).toContainText('Workspace ready!', {
      timeout: 35_000,
    });

    // bd init really ran: it writes dolt_database, in server mode on the
    // wizard's own Dolt server, and nothing created a stray embedded store.
    const meta = JSON.parse(
      readFileSync(join(SETUP_TEST_DIR, '.beads', 'metadata.json'), 'utf-8'),
    ) as { dolt_database?: string; dolt_mode?: string };
    expect(meta.dolt_database).toBeTruthy();
    expect(meta.dolt_mode).toBe('server');
    expect(existsSync(join(SETUP_TEST_DIR, '.beads', 'embeddeddolt'))).toBe(false);
    expect(doltServersUnder(SETUP_TEST_DIR)).toHaveLength(1);

    // The wizard switched to the new workspace; create a bead there from the form.
    await expect(page.getByTestId('active-workspace')).toContainText('loupe-e2e-setup-test', {
      timeout: 15_000,
    });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'New Bead' }).click();
    await page.getByTestId('issue-title').fill('lo-1p6v first bead in a wizard workspace');
    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.getByTestId('create-bead').click();

    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('created-bead-id')).toHaveText(new RegExp(`^${PREFIX}-\\w+$`));
  });
});
