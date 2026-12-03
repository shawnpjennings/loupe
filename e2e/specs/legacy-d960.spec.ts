import { test, expect } from '../fixtures';
import { bdShowJson, bdDeleteTestBead, bdDeleteByExactTitles } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
// Honor the isolated-run port override (lo-0us5) — hardcoding 3002 made this
// spec depend on whatever server happened to be on 3002.
const API_BASE = `http://localhost:${process.env.PORT || 3002}`;

const createdBeadIds: string[] = [];
// Titles recorded BEFORE Create is clicked, so a bead whose ID was never
// read (success panel timed out) is still swept in afterAll (lo-ca3w).
const createdTitles: string[] = [];

test.describe('legacy-d960 — Simplified Create Bead form (templates removed)', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
    await bdDeleteByExactTitles(createdTitles, WORKSPACE_ROOT);
  });

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 10000 });
  });

  test('renders only the simplified field set (no templates, no verify checkboxes)', async ({
    page,
  }) => {
    // Type-driven field set (bug default).
    await expect(page.getByTestId('issue-title')).toBeVisible();
    await expect(page.getByTestId('dynamic-type-fields')).toBeVisible();
    await expect(page.getByTestId('type-field-steps')).toBeVisible();
    await expect(page.getByTestId('upload-screenshot-btn')).toBeVisible();
    await expect(page.getByTestId('label-input')).toBeVisible();
    await expect(page.getByTestId('related-beads')).toBeVisible();

    // Type group: exactly bug / task / feature / epic.
    await expect(page.getByTestId('type-bug')).toBeVisible();
    await expect(page.getByTestId('type-task')).toBeVisible();
    await expect(page.getByTestId('type-feature')).toBeVisible();
    await expect(page.getByTestId('type-epic')).toBeVisible();

    // Removed surfaces from the templated form must not be present.
    await expect(page.getByTestId('template-selector')).toHaveCount(0);
    await expect(page.getByTestId('template-bug')).toHaveCount(0);
    await expect(page.getByTestId('template-task')).toHaveCount(0);
    await expect(page.getByTestId('template-verification')).toHaveCount(0);
    await expect(page.getByTestId('template-refactor')).toHaveCount(0);
    await expect(page.getByTestId('template-ui-polish')).toHaveCount(0);
    await expect(page.getByTestId('verify-checkboxes')).toHaveCount(0);
    await expect(page.getByTestId('verify-code')).toHaveCount(0);
    await expect(page.getByTestId('verify-browser')).toHaveCount(0);
    await expect(page.getByTestId('verify-desktop')).toHaveCount(0);
    await expect(page.getByTestId('verify-user')).toHaveCount(0);
    await expect(page.getByTestId('env-fields')).toHaveCount(0);
    await expect(page.getByTestId('field-step1')).toHaveCount(0);
    await expect(page.getByTestId('field-actual')).toHaveCount(0);
    await expect(page.getByTestId('field-expected')).toHaveCount(0);

    // No type aliases that were templates not types.
    await expect(page.getByTestId('type-ui-polish')).toHaveCount(0);
    await expect(page.getByTestId('type-refactor')).toHaveCount(0);
    await expect(page.getByTestId('type-verification')).toHaveCount(0);
  });

  test('AC builder defaults to CODE + BROWSER and is fully editable (lo-0us5)', async ({
    page,
  }) => {
    await page.getByTestId('type-feature').click();
    // Structured builder (lo-9skm): CODE + BROWSER on by default with detail text.
    await expect(page.getByTestId('ac-toggle-code')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('ac-toggle-browser')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('ac-input-code')).toHaveValue('agent must test using code');
    await expect(page.getByTestId('ac-input-browser')).toHaveValue('agent must test using browser');

    // The defaults are sensible, not fixed — drop them and author a custom line.
    await page.getByTestId('ac-toggle-code').click();
    await page.getByTestId('ac-toggle-browser').click();
    await page.getByTestId('ac-toggle-custom').click();
    const custom = page.getByTestId('ac-input-custom');
    await custom.fill('DESKTOP PASS — verify on macOS');
    await expect(custom).toHaveValue('DESKTOP PASS — verify on macOS');
  });

  test('full create flow writes structured AC to bd, no auto agent-ready label', async ({
    page,
  }) => {
    const title = `d960 spec ${Date.now()}`;
    createdTitles.push(title);
    // What the structured builder emits below. Loupe's builder does not expose a
    // user-editable done/[x] marker, so every authored item serializes unchecked.
    const customAc =
      '- [ ] CODE PASS — agent must test using code\n- [ ] BROWSER PASS — pending\n- [ ] DESKTOP PASS — verify on Linux';

    await page.getByTestId('issue-title').fill(title);

    // Feature type carries acceptance criteria (type-driven form).
    await page.getByTestId('type-feature').click();
    await expect(page.getByTestId('type-feature')).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('type-field-description').fill('Simple description, no auto-headings.');
    // Author AC via the structured builder: keep the CODE default, re-text
    // BROWSER to "pending", add a custom DESKTOP line. (lo-9skm / lo-0us5)
    await page.getByTestId('ac-input-browser').fill('pending');
    await page.getByTestId('ac-toggle-custom').click();
    await page.getByTestId('ac-input-custom').fill('DESKTOP PASS — verify on Linux');

    // Add a label.
    const labelInput = page.getByTestId('label-input');
    await labelInput.fill('d960-spec');
    await labelInput.press('Enter');
    await expect(page.getByTestId('label-chip-d960-spec')).toBeVisible();

    // Submit.
    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.getByTestId('create-bead').click();

    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 15000 });
    const beadId = (await page.getByTestId('created-bead-id').textContent()) || '';
    expect(beadId).toMatch(/^lo-\w+$/);
    createdBeadIds.push(beadId);

    // Verify the bead in bd.
    const bead = await bdShowJson(beadId, WORKSPACE_ROOT);
    expect(bead.title).toBe(title);
    expect(bead.issue_type).toBe('feature');
    expect(bead.acceptance_criteria).toBe(customAc);
    expect(bead.description).toContain('Simple description, no auto-headings.');

    const labels = (bead.labels as string[]) || [];
    expect(labels).toContain('d960-spec');
    // 'agent-ready' is no longer auto-injected post-d960.
    expect(labels).not.toContain('agent-ready');
    // No screenshot uploaded — no has-screenshot label either.
    expect(labels).not.toContain('has-screenshot');
  });

  test('related beads chip input attaches related deps after creation', async ({ page }) => {
    // Create a target bead first via the API so we have something to relate to.
    const targetReq = await fetch(`${API_BASE}/api/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: `d960 related target ${Date.now()}`,
        type: 'task',
        priority: 3,
      }),
    });
    const target = (await targetReq.json()) as { id: string };
    createdBeadIds.push(target.id);

    // Reload the page so it picks up the bead in any caches.
    await page.reload();
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 10000 });

    const title = `d960 related ${Date.now()}`;

    createdTitles.push(title);
    await page.getByTestId('issue-title').fill(title);

    const relatedInput = page.getByTestId('related-beads');
    await relatedInput.fill(target.id);
    await relatedInput.press('Enter');

    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.getByTestId('create-bead').click();

    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 15000 });
    const beadId = (await page.getByTestId('created-bead-id').textContent()) || '';
    createdBeadIds.push(beadId);

    const bead = await bdShowJson(beadId, WORKSPACE_ROOT);
    const deps =
      (bead.dependencies as Array<{ id: string; dependency_type: string }> | undefined) ?? [];
    const relatedDep = deps.find((d) => d.id === target.id);
    expect(relatedDep, `expected related dep on ${target.id}`).toBeTruthy();
    expect(relatedDep?.dependency_type).toBe('related');
  });
});
