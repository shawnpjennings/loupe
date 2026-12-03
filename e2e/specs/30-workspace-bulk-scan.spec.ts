import { test, expect } from '../fixtures';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { openWorkspaceList, openWorkspaceMenu } from '../helpers/open-workspace-list';

/**
 * Scans run against a throwaway root holding one fresh workspace, not the user's real
 * ~/projects: scanning that registered every project on the machine in the test
 * server's list, the Loupe repo included (a second "loupe", and the real tracker one
 * click away; lo-od5g).
 */
const API = `http://127.0.0.1:${Number(process.env.PORT || 3013)}`;
const SCAN_ROOT = `/tmp/loupe-e2e-scan-${Number(process.env.PORT || 3013)}`;
const FOUND = join(SCAN_ROOT, 'scan-found');

test.beforeAll(() => {
  rmSync(SCAN_ROOT, { recursive: true, force: true });
  mkdirSync(FOUND, { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: FOUND });
  execFileSync('bd', ['init', '--prefix', 'scanfound', '--quiet'], { cwd: FOUND, timeout: 90_000 });
});

test.afterAll(async () => {
  await fetch(`${API}/api/workspace/remove`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: FOUND }),
  }).catch(() => undefined);
  rmSync(SCAN_ROOT, { recursive: true, force: true });
});

test.describe('Workspace Bulk Scan', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    // Wait for the workspace switcher to load
    await expect(page.getByTestId('workspace-switcher')).toBeVisible({ timeout: 5000 });
    // Scan lives in the header workspace menu (lo-2yj6).
    await openWorkspaceMenu(page);
  });

  test('shows bulk scan panel when Scan button is clicked', async ({ page }) => {
    const scanBtn = page.getByTestId('bulk-scan-toggle');
    await expect(scanBtn).toBeVisible();
    await expect(scanBtn).toHaveText('Scan');

    await scanBtn.click();

    const panel = page.getByTestId('bulk-scan-panel');
    await expect(panel).toBeVisible();

    const input = page.getByTestId('bulk-scan-input');
    await expect(input).toBeVisible();
    await expect(input).toHaveValue('~/projects');

    const submitBtn = page.getByTestId('bulk-scan-submit');
    await expect(submitBtn).toBeVisible();
    await expect(submitBtn).toHaveText('Scan');
  });

  test('bulk scan discovers the workspaces under a folder', async ({ page }) => {
    // Open the bulk scan panel
    await page.getByTestId('bulk-scan-toggle').click();
    await expect(page.getByTestId('bulk-scan-panel')).toBeVisible();

    await page.getByTestId('bulk-scan-input').fill(SCAN_ROOT);
    await page.getByTestId('bulk-scan-submit').click();

    // Wait for result message
    const result = page.getByTestId('bulk-scan-result');
    await expect(result).toBeVisible({ timeout: 10000 });

    // Should show either "Found X new workspaces" or "No new workspaces found"
    // (depends on how many are already registered)
    const text = await result.textContent();
    expect(text).toBeTruthy();
    expect(text!.match(/Found \d+ new workspace|No new workspaces found/)).toBeTruthy();
  });

  test('workspace list updates after bulk scan', async ({ page }) => {
    // Workspace list is collapsed under the dropdown in the 4-panel shell.
    await openWorkspaceList(page);
    await expect(page.getByTestId('workspace-list')).toBeVisible({ timeout: 8000 });

    // Open bulk scan and submit
    await page.getByTestId('bulk-scan-toggle').click();
    await page.getByTestId('bulk-scan-input').fill(SCAN_ROOT);
    await page.getByTestId('bulk-scan-submit').click();
    await expect(page.getByTestId('bulk-scan-result')).toBeVisible({ timeout: 10000 });

    // The workspace list should contain known workspaces like loupe
    const workspaceList = page.getByTestId('workspace-list');
    await expect(workspaceList).toBeVisible();

    // The suite's own 'loupe' workspace and the scanned one are listed
    const names = workspaceList.getByTestId('workspace-name');
    const allNames = await names.allTextContents();
    const hasLoupe = allNames.some((n) => n.toLowerCase().includes('loupe'));
    expect(hasLoupe).toBe(true);
    expect(allNames.some((n) => n.includes('scan-found'))).toBe(true);
  });

  test('bulk scan with custom path via Enter key', async ({ page }) => {
    await page.getByTestId('bulk-scan-toggle').click();

    const input = page.getByTestId('bulk-scan-input');
    await input.clear();
    await input.fill(SCAN_ROOT);
    await input.press('Enter');

    const result = page.getByTestId('bulk-scan-result');
    await expect(result).toBeVisible({ timeout: 10000 });
    const text = await result.textContent();
    expect(text).toBeTruthy();
  });

  test('toggling Scan button hides bulk scan panel', async ({ page }) => {
    const scanBtn = page.getByTestId('bulk-scan-toggle');
    await scanBtn.scrollIntoViewIfNeeded();

    // Open
    await scanBtn.click();
    await expect(page.getByTestId('bulk-scan-panel')).toBeVisible();

    // Close — re-resolve after panel mount (layout may shift)
    await scanBtn.scrollIntoViewIfNeeded();
    await scanBtn.click();
    await expect(page.getByTestId('bulk-scan-panel')).toBeHidden({ timeout: 5000 });
  });
});
