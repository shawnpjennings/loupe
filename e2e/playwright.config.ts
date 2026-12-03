import { defineConfig, devices } from '@playwright/test';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// Test servers default to dedicated test ports, never the dev ports 3002/5176, so a
// bare `npx playwright test` or `npm run test:e2e` can't take down a running Loupe
// (lo-ma1g). Set here so workers and every spec's `process.env.PORT` see the same value.
process.env.PORT ||= '3013';
process.env.VITE_PORT ||= '5191';
const SERVER_PORT = Number(process.env.PORT);
const CLIENT_PORT = Number(process.env.VITE_PORT);

// Per-run Loupe global-state dir (active workspace, registry, display names).
// The test server (start-dev.sh, which seeds it from a COPY of ~/.loupe) and
// the spec runner both inherit it, so tests never write the user's real
// ~/.loupe — isolated ports alone don't isolate this state (lo-zy1r).
process.env.LOUPE_HOME ||= join(tmpdir(), `loupe-e2e-home-${SERVER_PORT}`);

// lo-od5g: bd follows BEADS_DIR whatever folder it runs in, so with it set (the real
// tracker lives in a private repo once Loupe is public) every bd call a test or a test
// server makes would land in that tracker. Nothing here may use it. The few specs
// that check the private record read it back from LOUPE_TRACKER_BEADS_DIR
// (helpers/tracker-bd.ts).
if (process.env.BEADS_DIR) {
  process.env.LOUPE_TRACKER_BEADS_DIR ||= process.env.BEADS_DIR;
  delete process.env.BEADS_DIR;
}

// The test server's Vite allow-list (lo-uk1f): one reserved-TLD name, so the spec can prove a
// listed host is served and an unlisted one is refused without any real machine name.
process.env.LOUPE_ALLOWED_HOSTS ||= 'loupe-e2e.example';

export default defineConfig({
  globalSetup: './global-setup.ts',
  globalTeardown: './global-teardown.ts',
  testDir: './specs',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  timeout: 60_000,
  reporter: 'html',
  use: {
    baseURL: `http://127.0.0.1:${CLIENT_PORT}`,
    headless: true,
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
    navigationTimeout: 60_000,
    // Ultrawide layout — all four panels side-by-side (lg breakpoint ≥1200)
    viewport: { width: 1600, height: 900 },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'bash ./scripts/start-dev.sh',
    url: `http://127.0.0.1:${CLIENT_PORT}/`,
    cwd: __dirname,
    // Local: reuse a healthy dev server (agents often rerun after partial runs).
    // CI: always start fresh (run-tests.sh kills ports first).
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // SIGTERM (not Playwright's default SIGKILL) so start-dev.sh's trap runs and the
    // API server's handler stops the Dolt servers it started (lo-27a4).
    gracefulShutdown: { signal: 'SIGTERM', timeout: 15_000 },
  },
});
