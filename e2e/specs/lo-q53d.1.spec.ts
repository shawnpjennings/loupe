import { test, expect } from '../fixtures';
import { resetShellStorage } from '../helpers/reset-shell-storage';

/**
 * lo-q53d.1 — Flameshot → Loupe canvas ingest.
 *
 * POST /api/canvas/ingest broadcasts the image over the existing SSE hub; the
 * canvas drops it on exactly like a paste. This is the contract Flameshot uses:
 *   flameshot gui --raw | curl --data-binary @- http://localhost:3002/api/canvas/ingest
 *
 * We wait for the live-indicator (SSE connected) before POSTing, because SSE
 * does not replay events emitted before a client subscribes.
 */

// 1x1 PNG — enough to exercise the full raw → SSE → canvas path.
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test.describe('Flameshot → canvas ingest over SSE [lo-q53d.1]', () => {
  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('empty-state')).toBeVisible({ timeout: 20000 });
    // SSE must be connected or the ingest broadcast is missed.
    await expect(page.getByTestId('live-indicator')).toHaveAttribute(
      'title',
      'Live updates active',
      { timeout: 20000 },
    );
  });

  test('a raw image POST lands on the canvas with no manual paste', async ({
    page,
    request,
    baseURL,
  }) => {
    const res = await request.post(`${baseURL}/api/canvas/ingest`, {
      headers: { 'content-type': 'image/png' },
      data: Buffer.from(PNG_BASE64, 'base64'),
    });
    expect(res.ok()).toBe(true);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.bytes).toBeGreaterThan(0);

    // Empty state is replaced by the image + a strip slot.
    await expect(page.getByTestId('empty-state')).toHaveCount(0, { timeout: 10000 });
    await expect(page.getByTestId('screenshot-strip')).toBeVisible();
    await expect(page.getByTestId('screenshot-thumb-0')).toBeVisible();
  });

  test('a JSON { data } payload also ingests onto the canvas', async ({
    page,
    request,
    baseURL,
  }) => {
    const res = await request.post(`${baseURL}/api/canvas/ingest`, {
      data: { data: `data:image/png;base64,${PNG_BASE64}` },
    });
    expect(res.ok()).toBe(true);
    await expect(page.getByTestId('screenshot-thumb-0')).toBeVisible({ timeout: 10000 });
  });

  test('an empty payload is rejected with 400', async ({ request, baseURL }) => {
    const res = await request.post(`${baseURL}/api/canvas/ingest`, { data: {} });
    expect(res.status()).toBe(400);
  });
});
