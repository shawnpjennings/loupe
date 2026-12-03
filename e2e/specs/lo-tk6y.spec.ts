import { test, expect } from '../fixtures';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-tk6y — COPY CONTEXT told every user's agent to write e2e/specs/<id>.spec.ts and to run a
 * non-stock `bd close <id> --notes "..."`; stock bd has only `-r/--reason`. The prompt now uses
 * stock bd commands and the user's own test conventions.
 */
const API = `http://127.0.0.1:${Number(process.env.PORT || 3013)}`;
const created: string[] = [];

test.describe('COPY CONTEXT is project-neutral and uses stock bd [lo-tk6y]', () => {
  test.afterAll(async () => {
    for (const id of created) await bdDeleteTestBead(id, TEST_WORKSPACE);
  });

  test('the copied prompt closes with --reason and names no Loupe-repo paths', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const resp = await fetch(`${API}/api/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: `lo-tk6y copy context ${Date.now()}`,
        type: 'bug',
        priority: 2,
        description: '## Steps to reproduce\n1. Open the app',
      }),
    });
    const { id } = (await resp.json()) as { id: string };
    created.push(id);

    await page.goto('/kanban');
    const card = page.getByTestId(`kanban-card-${id}`);
    await expect(card).toBeVisible({ timeout: 20_000 });
    await card.click();

    const copyBtn = page.getByTestId('bead-editor-copy-agent-context');
    await expect(copyBtn).toBeVisible({ timeout: 15_000 });
    await copyBtn.click();
    await expect(copyBtn).toHaveText(/copied/i, { timeout: 5_000 });

    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain(`bd update ${id} --claim`);
    expect(text).toContain(`bd close ${id} --reason`);
    expect(text).not.toContain('--notes');
    expect(text).not.toContain('e2e/specs/');
    expect(text).not.toMatch(/gate notes/i);
  });
});
