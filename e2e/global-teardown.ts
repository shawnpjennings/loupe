import { OWNED_ROOTS, stopDoltServersUnder } from './helpers/setup-test-dolt';

/**
 * lo-27a4 — the last line of defence against Dolt servers outliving a run.
 *
 * Temp workspaces under the suite's own roots are server-mode bd workspaces, and
 * `bd` auto-starts a `dolt sql-server` for them (`-H 127.0.0.1 -P <port>`) on
 * first use. Loupe's server didn't start those, so its SIGTERM handler can't stop
 * them; each spec's afterAll does, but a spec killed mid-run never reaches it.
 * This stops any still running under OWNED_ROOTS (stopDoltServersUnder refuses
 * every other dir, so the repo's own :3307 Dolt is never touched).
 */
export async function stopTestDoltServers(roots: string[] = OWNED_ROOTS): Promise<number[]> {
  const stopped: number[] = [];
  for (const root of roots) {
    stopped.push(...(await stopDoltServersUnder(root)));
  }
  return stopped;
}

export default async function globalTeardown(): Promise<void> {
  const stopped = await stopTestDoltServers();
  if (stopped.length > 0) {
    console.log(`[global-teardown] stopped ${stopped.length} leftover test Dolt server(s)`);
  }
}
