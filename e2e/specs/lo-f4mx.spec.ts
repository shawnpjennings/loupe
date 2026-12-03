import { test, expect } from '../fixtures';
import { bdShowJson } from '../helpers/bd-helpers';
import { useBeadCleanup, createTrackedBead } from '../helpers/bead-cleanup';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-f4mx — the epic type's free-text "Child beads" textarea only wrote text
 * into the description; it linked nothing. It's replaced by a structured
 * child-bead chips field (editor + New Bead form) that re-parents the listed
 * beads on save, so they appear in the real Children list.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

test.describe('Structured child linking replaces the Child beads textarea [lo-f4mx]', () => {
  const beads = useBeadCleanup(WORKSPACE_ROOT);

  test('adding an id in the epic editor chips field links it as a real child on save', async ({
    page,
    request,
  }) => {
    const epicId = await createTrackedBead(
      request,
      BASE_URL,
      { title: 'lo-f4mx test epic', type: 'epic', priority: 3 },
      beads,
    );
    const childId = await createTrackedBead(
      request,
      BASE_URL,
      { title: 'lo-f4mx test child', type: 'task', priority: 3 },
      beads,
    );

    await page.goto('/');
    await expect(page.getByTestId('bead-sort')).toBeVisible({ timeout: 20000 });
    await page.evaluate(
      (id) => window.dispatchEvent(new CustomEvent('loupe:select-bead', { detail: { id } })),
      epicId,
    );
    await expect(page.getByTestId('bead-editor-title')).not.toHaveValue('', { timeout: 15000 });

    // The old free-text textarea is gone; the chips field is there instead.
    await expect(page.locator('label', { hasText: /^Child beads$/ })).toHaveCount(0);
    const childInput = page.getByTestId('child-beads');
    await expect(childInput).toBeVisible();

    // Queue the child id as a chip, then save.
    await childInput.fill(childId);
    await childInput.press('Enter');
    await expect(page.getByTestId(`child-bead-chip-${childId}`)).toBeVisible();
    await page.getByTestId('bead-editor-save').click();

    // The child shows up in the real Children list…
    await expect(page.getByTestId(`bead-editor-child-${childId}`)).toBeVisible({
      timeout: 15000,
    });
    // …the queue chip is consumed…
    await expect(page.getByTestId(`child-bead-chip-${childId}`)).toHaveCount(0);

    // …and the link is real in bd (parent set on the child).
    await expect
      .poll(
        async () => {
          const child = await bdShowJson(childId, WORKSPACE_ROOT);
          return (child.parent as string | null) ?? null;
        },
        { timeout: 10000 },
      )
      .toBe(epicId);
  });

  test('the New Bead form offers the chips field for epics (no free-text textarea)', async ({
    page,
  }) => {
    await page.goto('/');
    const epicType = page.getByTestId('type-epic');
    await expect(epicType).toBeVisible({ timeout: 20000 });
    await epicType.click();

    await expect(page.getByTestId('child-beads')).toBeVisible();
    await expect(page.locator('label', { hasText: /^Child beads$/ })).toHaveCount(0);

    // Non-epic types don't show it.
    await page.getByTestId('type-bug').click();
    await expect(page.getByTestId('child-beads')).toHaveCount(0);
  });
});
