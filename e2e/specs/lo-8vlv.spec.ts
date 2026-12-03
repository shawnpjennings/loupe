import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { existsSync, readdirSync, unlinkSync } from 'node:fs';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-8vlv — export specs used to leak their generated HTML into exports/
 * (no afterAll cleanup), which also tripped the lo-rh9n hygiene spec. This
 * pins the full lifecycle: exporting creates exactly one known file, and
 * deleting that exact file returns exports/ to its pre-test state.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const EXPORTS_DIR = join(WORKSPACE_ROOT, 'exports');
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

const createdBeadIds: string[] = [];
const createdExportFiles: string[] = [];

function listExports(): string[] {
  return existsSync(EXPORTS_DIR) ? readdirSync(EXPORTS_DIR).sort() : [];
}

test.describe('Export specs leave no residue in exports/ [lo-8vlv]', () => {
  test.afterAll(async () => {
    // Backstop — the test itself already removed its file on the happy path.
    for (const f of createdExportFiles) {
      const p = join(EXPORTS_DIR, f);
      if (existsSync(p)) {
        try {
          unlinkSync(p);
        } catch {
          /* best effort */
        }
      }
    }
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
  });

  test('export creates one known file; exact-file cleanup restores the dir', async () => {
    const before = listExports();

    const createResp = await fetch(`${BASE_URL}/api/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'lo-8vlv residue check bead',
        type: 'task',
        priority: 3,
        description: 'Created by lo-8vlv.spec.ts; deleted in afterAll.',
      }),
    });
    const { id } = await createResp.json();
    createdBeadIds.push(id);

    const exportResp = await fetch(`${BASE_URL}/api/issues/${id}/export`, { method: 'POST' });
    expect(exportResp.status).toBe(200);
    const { filename } = await exportResp.json();
    createdExportFiles.push(filename);

    // Exactly the one expected file appeared.
    const during = listExports();
    expect(during).toContain(filename);
    expect(during.filter((f) => !before.includes(f))).toEqual([filename]);

    // Exact-file cleanup returns the dir to its pre-test state.
    unlinkSync(join(EXPORTS_DIR, filename));
    expect(listExports()).toEqual(before);
  });
});
