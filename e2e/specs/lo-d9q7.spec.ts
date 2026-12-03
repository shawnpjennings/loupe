/**
 * lo-d9q7: /api/issues/all must not fail with "bd list failed: Unknown error"
 * when the active workspace produces > 1 MB of bd JSON.
 *
 * Root cause was Node's default execFile maxBuffer (1 MB). runBd() now sets
 * maxBuffer to 64 MB and surfaces ERR_CHILD_PROCESS_STDIO_MAXBUFFER explicitly
 * if it ever happens again.
 *
 * The canary used to be a real large workspace (~1.02 MB of JSON), which
 * only exists on some machines, so the test skipped elsewhere. It now builds
 * its own (lo-12tt): a throwaway workspace bulk-loaded until `bd list --json`
 * is well over 1 MB, checked before the API call so the test can't pass on a
 * small workspace.
 */
import { test, expect } from '../fixtures';
import {
  altWsPath,
  altWorkspaceListBytes,
  setupAltWorkspace,
  teardownAltWorkspace,
} from '../helpers/alt-workspace';
import { ensureLoupeWorkspace } from '../helpers/ensure-loupe-workspace';

const ONE_MB = 1024 * 1024;
const BEADS = 80;
const DESC_CHARS = 20_000; // 80 × 20 KB ≈ 1.6 MB of descriptions alone

test.describe('lo-d9q7: /api/issues/all handles large workspaces (> 1 MB JSON)', () => {
  test.describe.configure({ timeout: 180_000 });

  test.beforeAll(async () => {
    test.setTimeout(180_000);
    // Bulk-load before the workspace is registered, so the server's issue cache
    // never holds a pre-import snapshot.
    await setupAltWorkspace({ bulk: { count: BEADS, descChars: DESC_CHARS } });
  });

  test.afterAll(async () => {
    await teardownAltWorkspace();
  });

  test('GET /api/issues/all returns 200 with every bead for a workspace whose bd JSON is over 1 MB', async ({
    request,
  }) => {
    const bytes = await altWorkspaceListBytes();
    expect(bytes, 'canary must be over the old 1 MB execFile default').toBeGreaterThan(ONE_MB);

    try {
      const switchResp = await request.post('/api/workspace/switch', {
        data: { path: altWsPath() },
      });
      expect(switchResp.ok(), 'switch to the large workspace should succeed').toBe(true);

      const allResp = await request.get('/api/issues/all', { timeout: 60_000 });
      expect(
        allResp.status(),
        'before the fix this was 500 with bd list failed: Unknown error',
      ).toBe(200);

      const parsed = (await allResp.json()) as { issues?: unknown[]; error?: string };
      expect(parsed.error, 'response should not carry an error field').toBeUndefined();
      expect(Array.isArray(parsed.issues), 'response.issues should be an array').toBe(true);
      // The bulk beads plus the setup seed bead.
      expect((parsed.issues as unknown[]).length).toBeGreaterThanOrEqual(BEADS);
    } finally {
      await ensureLoupeWorkspace();
    }
  });
});
