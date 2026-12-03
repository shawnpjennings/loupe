import { test, expect } from '../fixtures';
import { existsSync, mkdirSync } from 'fs';
import { ensureLoupeWorkspace, gotoWithLoupeWorkspace } from '../helpers/ensure-loupe-workspace';
import { openWorkspaceMenu } from '../helpers/open-workspace-list';
import { SETUP_TEST_DIR, teardownSetupTestWorkspace } from '../helpers/setup-test-dolt';

const TEST_PROJECT_DIR = SETUP_TEST_DIR;

test.describe('Setup Wizard', () => {
  test.beforeEach(async ({ page }) => {
    await gotoWithLoupeWorkspace(page);
    // Setup lives in the header workspace menu (lo-2yj6).
    await openWorkspaceMenu(page);
  });

  // afterAll also runs when a test fails. The full-setup test starts a Dolt
  // server for TEST_PROJECT_DIR that nothing else stops (the test server dies
  // by SIGKILL, so its shutdown hook never runs) — lo-1y66.
  test.afterAll(async () => {
    try {
      await ensureLoupeWorkspace();
    } catch {
      /* server may be stopping */
    }
    await teardownSetupTestWorkspace();
  });

  test('shows Setup button in the header workspace menu', async ({ page }) => {
    const setupToggle = page.getByTestId('setup-toggle');
    await setupToggle.scrollIntoViewIfNeeded();
    await expect(setupToggle).toBeVisible();
    await expect(setupToggle).toHaveText('Setup');
  });

  test('opens setup wizard panel when clicking Setup', async ({ page }) => {
    const setupToggle = page.getByTestId('setup-toggle');
    await setupToggle.scrollIntoViewIfNeeded();
    await setupToggle.click();
    const wizard = page.getByTestId('setup-wizard');
    await wizard.scrollIntoViewIfNeeded();
    await expect(wizard).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('setup-path-input')).toBeVisible();
    await expect(page.getByTestId('setup-prefix-input')).toBeVisible();
    await expect(page.getByTestId('setup-run-btn')).toBeVisible();
  });

  test('closes setup wizard panel when clicking Cancel', async ({ page }) => {
    await page.getByTestId('setup-toggle').click();
    await expect(page.getByTestId('setup-wizard')).toBeVisible();
    await page.getByTestId('setup-cancel').click();
    await expect(page.getByTestId('setup-wizard')).not.toBeVisible();
  });

  test('disables run button when path is empty', async ({ page }) => {
    await page.getByTestId('setup-toggle').click();
    const btn = page.getByTestId('setup-run-btn');
    await expect(btn).toBeDisabled();
  });

  test('enables run button when path is entered', async ({ page }) => {
    await page.getByTestId('setup-toggle').click();
    await page.getByTestId('setup-path-input').fill('/tmp/test-project');
    const btn = page.getByTestId('setup-run-btn');
    await expect(btn).toBeEnabled();
  });

  test('runs full setup wizard and shows success result', async ({ page }) => {
    // Clean up any previous test run: stop its Dolt server (matched by cwd —
    // the old `pkill -f "dolt.*<dir>"` never matched, the path isn't in argv)
    // and remove the dir.
    await teardownSetupTestWorkspace();
    mkdirSync(TEST_PROJECT_DIR, { recursive: true });

    // Open the setup wizard
    await page.getByTestId('setup-toggle').click();
    await expect(page.getByTestId('setup-wizard')).toBeVisible();

    // Fill in path and prefix
    await page.getByTestId('setup-path-input').fill(TEST_PROJECT_DIR);
    await page.getByTestId('setup-prefix-input').fill('e2e-');

    // Click run — wait for the API response
    const setupResponse = page.waitForResponse(
      (resp) => resp.url().includes('/api/workspace/setup') && resp.status() === 200,
    );
    await page.getByTestId('setup-run-btn').click();

    // Wait for the setup to complete (may take up to 30s for Dolt init + server start)
    const response = await setupResponse;
    const body = await response.json();
    expect(body.success).toBe(true);

    // Verify the result UI shows success
    const resultEl = page.getByTestId('setup-result');
    await expect(resultEl).toBeVisible({ timeout: 35000 });
    await expect(resultEl).toContainText('Workspace ready!');
    await expect(resultEl).toContainText('e2e-');

    // Verify artifacts on disk
    expect(existsSync(`${TEST_PROJECT_DIR}/.beads`)).toBe(true);
    expect(existsSync(`${TEST_PROJECT_DIR}/.beads/dolt/.dolt`)).toBe(true);
  });

  test('shows error when setup path is invalid', async ({ page }) => {
    await page.getByTestId('setup-toggle').click();
    await page.getByTestId('setup-path-input').fill('/nonexistent/invalid/path');

    const setupResponse = page.waitForResponse(
      (resp) => resp.url().includes('/api/workspace/setup') && resp.status() === 200,
    );
    await page.getByTestId('setup-run-btn').click();

    const response = await setupResponse;
    const body = await response.json();
    expect(body.success).toBe(false);

    // Verify the result UI shows failure
    const resultEl = page.getByTestId('setup-result');
    await expect(resultEl).toBeVisible({ timeout: 10000 });
    await expect(resultEl).toContainText('Setup failed');

    // Verify retry button appears
    await expect(page.getByTestId('setup-retry-btn')).toBeVisible();
  });

  test('retry button resets form after failure', async ({ page }) => {
    await page.getByTestId('setup-toggle').click();
    await page.getByTestId('setup-path-input').fill('/nonexistent/invalid/path');

    const responsePromise = page.waitForResponse((resp) =>
      resp.url().includes('/api/workspace/setup'),
    );
    await page.getByTestId('setup-run-btn').click();
    await responsePromise;

    // Wait for failure result
    await expect(page.getByTestId('setup-result')).toBeVisible({ timeout: 10000 });

    // Click retry
    await page.getByTestId('setup-retry-btn').click();

    // Form should be visible again (result hidden)
    await expect(page.getByTestId('setup-path-input')).toBeVisible();
    await expect(page.getByTestId('setup-result')).not.toBeVisible();
  });
});
