import { test, expect } from '../fixtures';
import { useBeadCleanup, createTrackedBead } from '../helpers/bead-cleanup';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-357j — /api/issues/all must serve `labels: string[]` for every issue,
 * including a bead with zero labels. `bd list --json` omits the key for such
 * beads, and the mutation-triggered cache refresh goes through bd, so a freshly
 * created no-label bead is exactly the case that used to leak `labels: undefined`.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const API = `http://127.0.0.1:${SERVER_PORT}`;

test.describe('lo-357j — zero-label bead is served with labels: []', () => {
  const beads = useBeadCleanup(WORKSPACE_ROOT);
  const title = `lo-357j no-label probe ${Date.now()}`;
  let id = '';

  test.beforeAll(async ({ request }) => {
    id = await createTrackedBead(
      request,
      API,
      { title, type: 'task', priority: 3, labels: [] },
      beads,
    );
  });

  test('API: the no-label bead (and every other issue) has labels: string[]', async ({
    request,
  }) => {
    type Issue = { id: string; labels?: unknown };
    let mine: Issue | undefined;
    let issues: Issue[] = [];
    // The create invalidates the cache; poll until the refreshed list carries it.
    await expect
      .poll(
        async () => {
          const resp = await request.get(`${API}/api/issues/all`);
          expect(resp.ok()).toBeTruthy();
          issues = ((await resp.json()) as { issues: Issue[] }).issues;
          mine = issues.find((i) => i.id === id);
          return Boolean(mine);
        },
        { timeout: 30_000 },
      )
      .toBe(true);

    expect(mine!.labels).toEqual([]);
    const bad = issues
      .filter(
        (i) =>
          !Array.isArray(i.labels) || !(i.labels as unknown[]).every((l) => typeof l === 'string'),
      )
      .map((i) => i.id);
    expect(bad).toEqual([]);
  });

  test('UI: List (/) and Table (/list) render the no-label bead with no console errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page.getByTestId(`bead-row-title-${id}`)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId(`bead-row-title-${id}`)).toContainText(title);

    await page.goto('/list');
    await expect(page.getByTestId(`list-row-${id}`)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId(`list-row-${id}`)).toContainText(title);

    expect(errors).toEqual([]);
  });
});
