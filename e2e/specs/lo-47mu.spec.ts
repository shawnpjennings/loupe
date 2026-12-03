import { test, expect } from '../fixtures';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { resetShellStorage } from '../helpers/reset-shell-storage';

/**
 * lo-47mu — the README's Flameshot command
 *   flameshot gui --raw | curl --data-binary @- "http://localhost:${PORT:-3002}/api/canvas/ingest"
 * was rejected ("No image payload"): with no -H, curl sends
 * application/x-www-form-urlencoded, which the route did not read. The route now
 * reads that body too, and accepts it when the bytes are an image.
 *
 * This runs the README's own line, with Flameshot swapped for `cat <png>` and the
 * port swapped for the test server's, so the README and the route stay in step.
 */
const execFileAsync = promisify(execFile);
const ROOT = join(__dirname, '..', '..');
const PNG = join(__dirname, '..', 'fixtures', 'test-screenshot.png');

function readmeFlameshotLine(): string {
  const line = readFileSync(join(ROOT, 'README.md'), 'utf-8')
    .split('\n')
    .find((l) => l.startsWith('flameshot gui --raw | curl'));
  if (!line) throw new Error('README no longer has the Flameshot curl line');
  return line.trim();
}

test.describe("The README's Flameshot curl command puts the image on the canvas [lo-47mu]", () => {
  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
    await expect(page.getByTestId('empty-state')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('live-indicator')).toHaveAttribute(
      'title',
      'Live updates active',
      { timeout: 20_000 },
    );
  });

  test('the README line, run as written against the test server, lands the PNG on the canvas', async ({
    page,
  }) => {
    const readme = readmeFlameshotLine();
    expect(readme).toBe(
      'flameshot gui --raw | curl --data-binary @- "http://localhost:${PORT:-3002}/api/canvas/ingest"',
    );
    const apiPort = Number(process.env.PORT || 3013);
    const cmd = readme
      .replace('flameshot gui --raw', `cat ${JSON.stringify(PNG)}`)
      .replace('http://localhost:${PORT:-3002}', `http://127.0.0.1:${apiPort}`)
      // -s: no progress meter; -w: print the status after the body.
      .replace('curl ', "curl -s -w '\\n%{http_code}' ");
    expect(cmd).not.toContain('Content-Type');
    const { stdout } = await execFileAsync('bash', ['-c', cmd], { timeout: 30_000 });
    const [body, code] = stdout.trim().split('\n');
    expect(code, body).toBe('200');
    expect((JSON.parse(body) as { ok: boolean }).ok).toBe(true);

    await expect(page.getByTestId('empty-state')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId('screenshot-thumb-0')).toBeVisible();
  });

  test('a form-encoded body that is not an image is still refused', async ({ page }) => {
    const apiPort = Number(process.env.PORT || 3013);
    const { stdout } = await execFileAsync(
      'bash',
      [
        '-c',
        `printf 'title=hello&x=1' | curl -s -w '\\n%{http_code}' --data-binary @- http://127.0.0.1:${apiPort}/api/canvas/ingest`,
      ],
      { timeout: 30_000 },
    );
    expect(stdout.trim().split('\n').pop()).toBe('400');
    await expect(page.getByTestId('empty-state')).toBeVisible();
  });
});
