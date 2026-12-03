import { test, expect } from '../fixtures';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

const SERVER_PORT = Number(process.env.PORT || 3013);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

test.describe('Workspace Persistence [lo-ke2]', () => {
  test('active workspace persists across page reloads', async ({ page }) => {
    // First ensure workspace is set to the suite's own `loupe` workspace (lo-od5g:
    // never the repo root, which is the real tracker / the demo seed).
    const projectRoot = TEST_WORKSPACE;
    await fetch(`${BASE_URL}/api/workspace/switch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: projectRoot }),
    });

    // Load app and wait for workspace to resolve
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // Assert workspace name shown in sidebar
    const activeWorkspace = page.getByTestId('active-workspace');
    await expect(activeWorkspace).toBeVisible({ timeout: 10000 });
    const workspaceName = await activeWorkspace.textContent();
    expect(workspaceName).toBeTruthy();

    // Call GET /api/workspace and assert response.root contains 'loupe'
    const resp = await fetch(`${BASE_URL}/api/workspace`);
    expect(resp.ok).toBe(true);
    const body = await resp.json();
    expect(body.root).toContain('loupe');

    // Reload the page
    await page.reload();
    await page.waitForLoadState('domcontentloaded');

    // Wait for workspace to resolve again
    const activeWorkspaceAfter = page.getByTestId('active-workspace');
    await expect(activeWorkspaceAfter).toBeVisible({ timeout: 10000 });

    // Assert workspace name is the same after reload (persisted, not lost)
    const workspaceNameAfter = await activeWorkspaceAfter.textContent();
    expect(workspaceNameAfter).toBe(workspaceName);
  });
});
