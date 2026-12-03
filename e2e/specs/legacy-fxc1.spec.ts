import { test, expect } from '../fixtures';
import { bdShowJson, bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const API_BASE = `http://localhost:${process.env.PORT || 3002}`;

const createdBeadIds: string[] = [];

test.describe('legacy-fxc1 — Loupe API whitelist passes structured fields', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  test('POST /api/issues writes acceptance_criteria, notes, design, related', async ({
    request,
  }) => {
    const acText = '- [ ] CODE PASS — fxc1 test\n- [ ] BROWSER PASS — fxc1 test';
    const notesText = 'Notes from fxc1 spec.';
    const designText = 'Design notes from fxc1 spec.';

    const res = await request.post(`${API_BASE}/api/issues`, {
      data: {
        title: `fxc1 spec POST ${Date.now()}`,
        description: 'Spec-created bead exercising new whitelist on POST.',
        type: 'task',
        priority: 3,
        labels: ['fxc1-spec'],
        acceptance_criteria: acText,
        notes: notesText,
        design: designText,
      },
    });
    expect(res.ok()).toBe(true);
    const json = (await res.json()) as { id: string; success: boolean };
    expect(json.success).toBe(true);
    expect(json.id).toMatch(/^lo-\w+$/);
    createdBeadIds.push(json.id);

    const bead = await bdShowJson(json.id, WORKSPACE_ROOT);
    expect(bead.acceptance_criteria).toBe(acText);
    expect(bead.notes).toBe(notesText);
    expect(bead.design).toBe(designText);
  });

  test('PUT /api/issues/:id updates acceptance_criteria, notes, design, and adds related dep', async ({
    request,
  }) => {
    // Create a baseline bead first.
    const createRes = await request.post(`${API_BASE}/api/issues`, {
      data: {
        title: `fxc1 spec PUT ${Date.now()}`,
        description: 'Baseline bead for PUT test.',
        type: 'task',
        priority: 3,
        labels: ['fxc1-spec'],
      },
    });
    expect(createRes.ok()).toBe(true);
    const created = (await createRes.json()) as { id: string };
    createdBeadIds.push(created.id);

    // Create a second bead to use as the related target.
    const targetRes = await request.post(`${API_BASE}/api/issues`, {
      data: {
        title: `fxc1 spec related-target ${Date.now()}`,
        type: 'task',
        priority: 3,
      },
    });
    const target = (await targetRes.json()) as { id: string };
    createdBeadIds.push(target.id);

    // PUT new structured fields + a related dep.
    const updatedAc = '- [x] CODE PASS — updated via PUT\n- [ ] BROWSER PASS — pending';
    const updatedNotes = 'Updated notes via PUT.';
    const updatedDesign = 'Updated design via PUT.';

    const putRes = await request.put(`${API_BASE}/api/issues/${created.id}`, {
      data: {
        acceptance_criteria: updatedAc,
        notes: updatedNotes,
        design: updatedDesign,
        related: [target.id],
      },
    });
    expect(putRes.ok()).toBe(true);

    // Verify everything landed.
    const bead = await bdShowJson(created.id, WORKSPACE_ROOT);
    expect(bead.acceptance_criteria).toBe(updatedAc);
    expect(bead.notes).toBe(updatedNotes);
    expect(bead.design).toBe(updatedDesign);

    const deps =
      (bead.dependencies as Array<{ id: string; dependency_type: string }> | undefined) ?? [];
    const relatedDep = deps.find((d) => d.id === target.id);
    expect(relatedDep, `expected related dep on ${target.id}`).toBeTruthy();
    expect(relatedDep?.dependency_type).toBe('related');
  });
});
