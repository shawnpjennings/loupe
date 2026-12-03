import { test, expect } from '../fixtures';
import http from 'node:http';

/**
 * lo-uk1f — the dev server refused an unlisted hostname, because the allowed hostnames were
 * hard-coded in client/vite.config.ts.
 * They now come from LOUPE_ALLOWED_HOSTS (untracked .env), comma-separated.
 * The test server runs with LOUPE_ALLOWED_HOSTS=loupe-e2e.example (playwright.config.ts).
 */
const CLIENT_PORT = Number(process.env.VITE_PORT || 5191);
const LISTED = (process.env.LOUPE_ALLOWED_HOSTS ?? '')
  .split(',')
  .map((h) => h.trim())
  .filter(Boolean);

/** GET / on the test server while presenting `host` as the requested hostname. */
function statusFor(host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.get(
      {
        host: '127.0.0.1',
        port: CLIENT_PORT,
        path: '/',
        headers: { Host: `${host}:${CLIENT_PORT}` },
      },
      (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      },
    );
    req.on('error', reject);
  });
}

test.describe('Dev server hostnames come from LOUPE_ALLOWED_HOSTS [lo-uk1f]', () => {
  test('the test server was started with a listed hostname', () => {
    expect(LISTED.length).toBeGreaterThan(0);
  });

  test('a hostname listed in LOUPE_ALLOWED_HOSTS is served', async () => {
    for (const host of LISTED) {
      expect(await statusFor(host), `listed host ${host}`).toBe(200);
    }
  });

  test('a hostname that is not listed is refused', async () => {
    expect(await statusFor('not-listed.example')).toBe(403);
  });

  test('the app still loads by address and shows the List panel', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/Loupe/);
    await expect(page.getByRole('button', { name: 'Capture', exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole('button', { name: 'ID', exact: true })).toBeVisible({
      timeout: 30_000,
    });
  });
});
