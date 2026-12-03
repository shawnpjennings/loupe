import type { FullConfig } from '@playwright/test';

/**
 * Workspace switch runs in scripts/start-dev.sh once the dev servers are up.
 * Global setup runs before webServer, so we only log here.
 */
async function globalSetup(_config: FullConfig): Promise<void> {
  console.log('[global-setup] Workspace switch deferred to start-dev.sh');
}

export default globalSetup;
