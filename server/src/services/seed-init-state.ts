/**
 * In-flight first-run seed inits, by workspace root (lo-oy36). Server start
 * fires the seed init and a bd health check at the same time; the health check
 * runs bd commands, and on bd 1.0.3 a bd command in a folder that is still
 * being initialized can race the init (it creates .beads/embeddeddolt). The
 * health check waits here first. Kept in its own module so bd-cli and
 * dolt-manager can share it without importing each other.
 */
const inFlight = new Map<string, Promise<void>>();

export function trackSeedInit(workspaceRoot: string, init: Promise<void>): void {
  inFlight.set(workspaceRoot, init);
  void init
    .catch(() => undefined)
    .finally(() => {
      if (inFlight.get(workspaceRoot) === init) inFlight.delete(workspaceRoot);
    });
}

export async function waitForSeedInit(workspaceRoot: string): Promise<void> {
  await inFlight.get(workspaceRoot)?.catch(() => undefined);
}
