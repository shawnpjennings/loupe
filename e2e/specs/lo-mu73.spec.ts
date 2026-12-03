import { test, expect } from '../fixtures';
import { execFile } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { altWsPath, setupAltWorkspace, teardownAltWorkspace } from '../helpers/alt-workspace';
import { ensureLoupeWorkspace } from '../helpers/ensure-loupe-workspace';
import { ALT_WS_ROOT } from '../helpers/setup-test-dolt';

/**
 * lo-mu73 — POST /api/issues/:id/move ran `bd move`, which bd 1.0.3 does not
 * have, so every Move to workspace failed with 500. Loupe now copies the bead
 * into the target and closes the source with "Moved to <new id>". Both
 * workspaces here are throwaway ones under /tmp; the active workspace is put
 * back to loupe and both are removed afterwards.
 */
const execFileAsync = promisify(execFile);
const API = `http://127.0.0.1:${Number(process.env.PORT || 3002)}`;
const SRC_PREFIX = 'e2esrc';

async function bdJson(args: string[], cwd: string): Promise<Record<string, unknown>> {
  const { stdout } = await execFileAsync('bd', [...args, '--json'], { cwd, timeout: 60_000 });
  const parsed = JSON.parse(stdout) as unknown;
  return (Array.isArray(parsed) ? parsed[0] : parsed) as Record<string, unknown>;
}

async function post(path: string, body: unknown): Promise<{ status: number; json: unknown }> {
  const r = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(90_000),
  });
  return { status: r.status, json: await r.json().catch(() => null) };
}

test.describe('Move to workspace works without `bd move` [lo-mu73]', () => {
  test.describe.configure({ timeout: 180_000 });
  let srcPath = '';
  let srcId = '';

  test.beforeAll(async () => {
    test.setTimeout(180_000);
    // Target: the shared throwaway workspace.
    await setupAltWorkspace();
    // Source: a second throwaway workspace beside it, with one bead to move.
    srcPath = join(ALT_WS_ROOT, `src-${Date.now()}`, 'e2e-srcws');
    mkdirSync(srcPath, { recursive: true });
    await execFileAsync('bd', ['init', '--prefix', SRC_PREFIX, '--server', '--quiet'], {
      cwd: srcPath,
      timeout: 90_000,
    });
    const created = await bdJson(
      [
        'create',
        'lo-mu73 bead to move',
        '--type',
        'bug',
        '--priority',
        '1',
        '--description',
        'MU73-DESC body',
        '--acceptance',
        '- [ ] MU73-AC check',
        '--label',
        'mu73-label',
      ],
      srcPath,
    );
    srcId = String(created.id);
    expect(srcId.startsWith(`${SRC_PREFIX}-`)).toBe(true);
  });

  test.afterAll(async () => {
    await ensureLoupeWorkspace().catch(() => undefined);
    await teardownAltWorkspace(); // removes everything under ALT_WS_ROOT, both workspaces included
  });

  test('moves a bead between two workspaces: copy in the target, source closed with a redirect', async () => {
    const sw = await post('/api/workspace/switch', { path: srcPath });
    expect(sw.status).toBe(200);
    try {
      const res = await post(`/api/issues/${srcId}/move`, { to_path: altWsPath() });
      expect(res.status, JSON.stringify(res.json)).toBe(200);
      const body = res.json as { new_id: string; target_rig: string };
      expect(body.new_id.startsWith('e2ealt-')).toBe(true);
      expect(body.target_rig).toBe('e2e-altws');

      const moved = await bdJson(['show', body.new_id], altWsPath());
      expect(moved.title).toBe('lo-mu73 bead to move');
      expect(moved.issue_type).toBe('bug');
      expect(moved.priority).toBe(1);
      expect(String(moved.description)).toContain('MU73-DESC');
      expect(String(moved.acceptance_criteria)).toContain('MU73-AC');
      expect(moved.labels).toEqual(['mu73-label']);
      expect(String(moved.notes)).toContain(`(Moved from ${srcId})`);

      const source = await bdJson(['show', srcId], srcPath);
      expect(source.status).toBe('closed');
      expect(String(source.close_reason)).toBe(`Moved to ${body.new_id}`);
    } finally {
      await ensureLoupeWorkspace();
    }
  });

  test('a target that is not a beads workspace is a clear 404, and nothing is written', async () => {
    const sw = await post('/api/workspace/switch', { path: srcPath });
    expect(sw.status).toBe(200);
    try {
      const fresh = await bdJson(['create', 'lo-mu73 stays put', '--type', 'task'], srcPath);
      const res = await post(`/api/issues/${String(fresh.id)}/move`, {
        to_path: '/tmp/lo-mu73-no-such-workspace',
      });
      expect(res.status).toBe(404);
      expect((res.json as { error: string }).error).toBe('Target workspace not found');
      const still = await bdJson(['show', String(fresh.id)], srcPath);
      expect(still.status).toBe('open');

      const missing = await post(`/api/issues/${SRC_PREFIX}-zzzzzz/move`, {
        to_path: altWsPath(),
      });
      expect(missing.status).toBe(404);
    } finally {
      await ensureLoupeWorkspace();
    }
  });
});
