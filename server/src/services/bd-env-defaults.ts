/**
 * Environment defaults for every bd process Loupe starts (lo-sacp).
 *
 * bd 1.0.3 auto-exports `.beads/issues.jsonl` after each write and, by default
 * (`export.git-add`), git-adds it. So every bead created or edited in Loupe left
 * that file STAGED in the user's repo, and their next commit carried it without
 * them ever running `git add`. Loupe turns the staging off; the file is still
 * kept up to date and shows as modified, for the user to commit when they want.
 *
 * A value the user sets (shell or `.env`) wins: `BD_EXPORT_GIT_ADD=true` brings
 * bd's own behaviour back.
 */
export const BD_ENV_DEFAULTS: Readonly<Record<string, string>> = {
  BD_EXPORT_GIT_ADD: 'false',
};

/** Fill in `BD_ENV_DEFAULTS` for keys `env` leaves unset. Mutates and returns `env`. */
export function applyBdEnvDefaults(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  for (const [key, value] of Object.entries(BD_ENV_DEFAULTS)) {
    if (env[key] === undefined || env[key] === '') env[key] = value;
  }
  return env;
}
