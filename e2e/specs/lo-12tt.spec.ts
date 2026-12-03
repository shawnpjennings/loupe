import { test, expect } from '../fixtures';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  ALT_WS_NAME,
  altWsPath,
  setupAltWorkspace,
  teardownAltWorkspace,
} from '../helpers/alt-workspace';
import { ALT_WS_ROOT, doltServersUnder } from '../helpers/setup-test-dolt';

/**
 * lo-12tt — specs used a real sibling workspace (switch to it, move beads
 * into it, use it as a large-JSON canary). The e2e server's workspace list is a
 * copy of the user's own, so those specs failed or skipped on any machine
 * without that project. They now create a throwaway workspace through
 * helpers/alt-workspace.ts.
 */
const E2E_ROOT = join(__dirname, '..');
const API = `http://127.0.0.1:${Number(process.env.PORT || 3002)}`;

/**
 * Names of real sibling workspaces on this machine that no spec may depend on, one per line in the
 * gitignored e2e/.real-workspaces.local (kept out of the repo: they are the maintainer's own
 * projects). Without that file only the ~/projects/<other> path check runs.
 */
const REAL_WORKSPACES_FILE = join(E2E_ROOT, '.real-workspaces.local');
const REAL_WORKSPACES = existsSync(REAL_WORKSPACES_FILE)
  ? readFileSync(REAL_WORKSPACES_FILE, 'utf-8')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
  : [];

/** Code lines (comments dropped) of every .ts file under e2e/specs and e2e/helpers. */
function codeLines(): { file: string; line: number; text: string }[] {
  const out: { file: string; line: number; text: string }[] = [];
  for (const dir of ['specs', 'helpers']) {
    for (const name of readdirSync(join(E2E_ROOT, dir))) {
      if (!name.endsWith('.ts')) continue;
      const file = `${dir}/${name}`;
      readFileSync(join(E2E_ROOT, file), 'utf-8')
        .split('\n')
        .forEach((text, i) => {
          const t = text.trim();
          if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
          out.push({ file, line: i + 1, text });
        });
    }
  }
  return out;
}

test.describe('lo-12tt: e2e never depends on a real sibling workspace', () => {
  test('no spec or helper names a real workspace or a ~/projects/<other> path in code', () => {
    const names = REAL_WORKSPACES.length
      ? new RegExp(`['"\`](${REAL_WORKSPACES.join('|')})['"\`/]`)
      : null;
    const paths = /\/home\/[^/'"`]+\/projects\/(?!loupe\b)/;
    const hits = codeLines()
      .filter((l) => !/(lo-12tt|lo-3naj\.10)\.spec\.ts$/.test(l.file)) // the two guard specs
      .filter((l) => names?.test(l.text) || paths.test(l.text))
      .map((l) => `${l.file}:${l.line}: ${l.text.trim()}`);
    expect(hits).toEqual([]);
  });

  test.describe('alt workspace lifecycle', () => {
    test.describe.configure({ timeout: 120_000 });

    test.afterAll(async () => {
      await teardownAltWorkspace();
    });

    test('setup registers a second workspace the UI lists; teardown removes it and its Dolt server', async ({
      page,
      request,
    }) => {
      const { seededId } = await setupAltWorkspace();
      expect(seededId.startsWith('e2ealt-')).toBe(true);

      // Server is back on loupe, and the alt workspace is registered.
      const active = (await (await request.get(`${API}/api/workspace`)).json()) as {
        name: string;
      };
      expect(active.name).toBe('loupe');
      const list = (await (await request.get(`${API}/api/workspace/list`)).json()) as {
        workspaces: { path: string }[];
      };
      expect(list.workspaces.map((w) => w.path)).toContain(altWsPath());

      // The workspace dropdown shows it.
      await page.goto('/');
      await page.getByTestId('active-workspace').click();
      await expect(
        page.getByTestId('workspace-list').getByRole('button', { name: ALT_WS_NAME }),
      ).toBeVisible({ timeout: 10_000 });

      await teardownAltWorkspace();
      const after = (await (await request.get(`${API}/api/workspace/list`)).json()) as {
        workspaces: { path: string }[];
      };
      expect(after.workspaces.map((w) => w.path)).not.toContain(altWsPath());
      expect(existsSync(ALT_WS_ROOT)).toBe(false);
      expect(doltServersUnder(ALT_WS_ROOT)).toEqual([]);
    });
  });
});
