import { join } from 'node:path';

/**
 * lo-od5g — the e2e suite's own bead workspace.
 *
 * Test servers used to open the repo root, so every run created (and deleted) test
 * beads in the repo's real tracker, and in the public repo, whose `.beads/` is the
 * STILL HERE demo seed, `lo-` specs would fail. scripts/start-dev.sh now builds a
 * fresh server-mode workspace here (prefix `lo`, so ids stay `lo-…`) and opens it.
 * Its folder is named `loupe`, so it shows as "loupe" in the workspace list.
 *
 * One per test API port, so a nested stack (lo-ta3p, lo-27a4) gets its own.
 */
const API_PORT = Number(process.env.PORT || 3013);

export const TEST_WORKSPACE_PARENT =
  process.env.LOUPE_E2E_WORKSPACE_PARENT || join('/tmp', `loupe-e2e-main-${API_PORT}`);

export const TEST_WORKSPACE = join(TEST_WORKSPACE_PARENT, 'loupe');
