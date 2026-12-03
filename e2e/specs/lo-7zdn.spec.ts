import { test, expect } from '../fixtures';
import { execFileSync } from 'node:child_process';
import { freePort, startDevProcess } from '../helpers/dev-process';

/**
 * lo-7zdn — the dev client used `host: true`, so it (and its /api proxy, which
 * edits beads and browses the filesystem) listened on every interface: LAN and
 * tailnet. It now listens on localhost unless LOUPE_HOST opts in.
 */
const VITE_READY = /ready in \d+/;

/** Local addresses something is listening on for `port` (from `ss -tln`). */
function listenAddresses(port: number): string[] {
  const out = execFileSync('ss', ['-tlnH', `sport = :${port}`], { encoding: 'utf-8' });
  return out
    .split('\n')
    .map((l) => l.trim().split(/\s+/)[3])
    .filter((a): a is string => Boolean(a));
}

test.describe('Dev client binds to localhost unless LOUPE_HOST opts in [lo-7zdn]', () => {
  test.describe.configure({ timeout: 120_000 });

  test('default: loopback only; the page still loads on localhost', async ({ page }) => {
    const port = await freePort();
    const client = await startDevProcess(
      'npm',
      ['run', 'dev', '--workspace=client'],
      { LOUPE_CLIENT_PORT: String(port) },
      VITE_READY,
    );
    try {
      const addrs = listenAddresses(port);
      expect(addrs.length).toBeGreaterThan(0);
      for (const a of addrs)
        expect(a, a).toMatch(/^(127\.0\.0\.1|\[::1\]|\[::ffff:127\.0\.0\.1\]):/);
      expect(client.output()).toContain('use --host to expose');
      await page.goto(`http://localhost:${port}/`);
      await expect(page.locator('#root')).toBeAttached();
    } finally {
      await client.stop();
    }
  });

  test('LOUPE_HOST=0.0.0.0: listens on all interfaces', async () => {
    const port = await freePort();
    const client = await startDevProcess(
      'npm',
      ['run', 'dev', '--workspace=client'],
      { LOUPE_CLIENT_PORT: String(port), LOUPE_HOST: '0.0.0.0' },
      VITE_READY,
    );
    try {
      expect(listenAddresses(port)).toContain(`0.0.0.0:${port}`);
      expect(client.output()).toMatch(/Network: +http:\/\//);
    } finally {
      await client.stop();
    }
  });
});
