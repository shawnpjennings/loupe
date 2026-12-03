import { join } from 'node:path';
import { homedir } from 'node:os';

/**
 * Directory for Loupe's global state (active-workspace.json, workspaces.json,
 * workspace-metadata.json). Defaults to ~/.loupe; LOUPE_HOME overrides it.
 *
 * e2e servers set LOUPE_HOME to a per-run temp dir so a test's workspace
 * switch/registration never lands in the user's real config — isolated PORTs
 * alone don't isolate this state (lo-zy1r). Resolved on every call so the
 * override applies even after import.
 */
export function loupeHomeDir(): string {
  const override = process.env.LOUPE_HOME;
  return override && override.trim().length > 0 ? override : join(homedir(), '.loupe');
}
