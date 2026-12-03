import { test, expect } from '../fixtures';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT, freePort, startDecoy, startDevProcess } from '../helpers/dev-process';

/**
 * lo-h3n3 — the stranger test (2026-11-27) found three dev-port problems:
 * the client port was hard-coded (5176, strictPort) with no setting; the Vite
 * /api proxy read VITE_API_PORT||3002 and ignored PORT, so a moved API was
 * silently bypassed and the UI talked to whatever ran on :3002; and
 * scripts/dev.sh sourced .env last, so .env beat the command line.
 */
const VITE_READY = /ready in \d+/;

test.describe('Dev ports are settable and the proxy follows PORT [lo-h3n3]', () => {
  test.describe.configure({ timeout: 120_000 });

  test('LOUPE_CLIENT_PORT moves the client and /api goes to PORT, in the browser', async ({
    page,
  }) => {
    const api = await startDecoy('api-on-PORT');
    const clientPort = await freePort();
    const client = await startDevProcess(
      'npm',
      ['run', 'dev', '--workspace=client'],
      { PORT: String(api.port), LOUPE_CLIENT_PORT: String(clientPort) },
      VITE_READY,
    );
    try {
      expect(client.output()).toContain(`:${clientPort}/`);
      await page.goto(`http://localhost:${clientPort}/`);
      const body = await page.evaluate(async () => (await fetch('/api/health')).json());
      expect(body).toEqual({ decoy: 'api-on-PORT' });
      // Writes take the same route: a bead create goes to PORT too.
      const created = await page.evaluate(async () =>
        (
          await fetch('/api/issues', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: 'lo-h3n3 must reach the decoy' }),
          })
        ).json(),
      );
      expect(created).toEqual({ decoy: 'api-on-PORT' });
      expect(api.hits()).toBeGreaterThanOrEqual(2);
    } finally {
      await client.stop();
      await api.close();
    }
  });

  test('VITE_API_PORT still overrides the proxy target', async ({ page }) => {
    const viaPort = await startDecoy('PORT');
    const viaOverride = await startDecoy('VITE_API_PORT');
    const clientPort = await freePort();
    const client = await startDevProcess(
      'npm',
      ['run', 'dev', '--workspace=client'],
      {
        PORT: String(viaPort.port),
        VITE_API_PORT: String(viaOverride.port),
        LOUPE_CLIENT_PORT: String(clientPort),
      },
      VITE_READY,
    );
    try {
      await page.goto(`http://localhost:${clientPort}/`);
      const body = await page.evaluate(async () => (await fetch('/api/health')).json());
      expect(body).toEqual({ decoy: 'VITE_API_PORT' });
      expect(viaPort.hits()).toBe(0);
    } finally {
      await client.stop();
      await viaPort.close();
      await viaOverride.close();
    }
  });

  test('npm run dev on non-default ports: the UI reaches the server it started, not :3002', async ({
    page,
  }) => {
    const apiPort = await freePort();
    const clientPort = await freePort();
    // A temp LOUPE_HOME whose workspace list holds a marker only this server knows.
    const home = mkdtempSync(join(tmpdir(), 'loupe-e2e-home-h3n3-'));
    const marker = `/tmp/lo-h3n3-marker-${Date.now()}`;
    writeFileSync(join(home, 'workspaces.json'), JSON.stringify([marker]));
    const dev = await startDevProcess(
      'npm',
      ['run', 'dev'],
      {
        PORT: String(apiPort),
        LOUPE_CLIENT_PORT: String(clientPort),
        LOUPE_HOME: home,
        LOUPE_HOST: '', // set (empty) so the repo .env can't expose this test client
      },
      VITE_READY,
      90_000,
    );
    try {
      await expect
        .poll(
          async () => (await fetch(`http://127.0.0.1:${apiPort}/health`).catch(() => null))?.status,
          {
            timeout: 60_000,
          },
        )
        .toBe(200);
      await page.goto(`http://localhost:${clientPort}/`);
      const list = (await page.evaluate(async () =>
        (await fetch('/api/workspace/list')).json(),
      )) as { workspaces: { path: string }[] };
      expect(list.workspaces.map((w) => w.path)).toContain(marker);
    } finally {
      await dev.stop();
      rmSync(home, { recursive: true, force: true });
    }
  });

  test('a value on the command line beats the same key in .env', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lo-h3n3-env-'));
    try {
      const envFile = join(dir, '.env');
      writeFileSync(
        envFile,
        [
          '# comment',
          'PORT=3002',
          'export FROM_FILE="hello world"',
          "QUOTED='single'",
          'EMPTY=',
          '',
        ].join('\n'),
      );
      const out = execFileSync(
        'bash',
        [
          '-c',
          'source "$1/scripts/load-env.sh"; load_env_file "$2"; printf "%s|%s|%s|%s" "$PORT" "$FROM_FILE" "$QUOTED" "${EMPTY-unset}"',
          '_',
          REPO_ROOT,
          envFile,
        ],
        { env: { PATH: process.env.PATH ?? '', PORT: '3742' }, encoding: 'utf-8' },
      );
      expect(out).toBe('3742|hello world|single|');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
