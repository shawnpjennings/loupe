import { execFileSync, spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * lo-od5g — bd against the project's REAL tracker, for the few specs that check the
 * record of how Loupe was built (lo-3naj.*, lo-bk26's guard). Everything else uses the
 * suite's own workspace (helpers/test-workspace.ts).
 *
 * Until the go-public tracker move the real tracker is the repo's own `.beads/`; after it,
 * it lives in a private repo reached through BEADS_DIR, which the harness hands over as
 * LOUPE_TRACKER_BEADS_DIR (playwright.config.ts strips BEADS_DIR for everything else).
 */
export const REPO_ROOT = join(__dirname, '..', '..');

/**
 * True when this checkout has the project's own tracker: LOUPE_TRACKER_BEADS_DIR, a
 * `.beads/redirect` to it, or a real database's `.beads/metadata.json`. A public clone has
 * only the demo seed, so record specs skip there. Checked on disk: running bd in a clone's
 * seed-only `.beads/` can quietly create a database in it.
 */
export function hasProjectTracker(): boolean {
  return (
    !!process.env.LOUPE_TRACKER_BEADS_DIR ||
    existsSync(join(REPO_ROOT, '.beads', 'redirect')) ||
    existsSync(join(REPO_ROOT, '.beads', 'metadata.json'))
  );
}

function trackerEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.BEADS_DIR;
  if (process.env.LOUPE_TRACKER_BEADS_DIR) env.BEADS_DIR = process.env.LOUPE_TRACKER_BEADS_DIR;
  return env;
}

export function trackerBd(args: string[]): string {
  return execFileSync('bd', args, { cwd: REPO_ROOT, env: trackerEnv(), encoding: 'utf-8' });
}

export function trackerBdSpawn(args: string[]): SpawnSyncReturns<string> {
  return spawnSync('bd', args, { cwd: REPO_ROOT, env: trackerEnv(), encoding: 'utf-8' });
}
