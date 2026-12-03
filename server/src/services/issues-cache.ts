import { bdListAll, type BdIssue } from './bd-cli.js';
import { listAllIssuesFast } from './issues-dolt-query.js';
import { withNormalizedLabels } from './issue-labels.js';

/**
 * In-memory cache for the full per-workspace issue list.
 *
 * Why this exists (lo-6ct5): GET /api/issues/all shelled out to
 * `bd list --json --all` on every request. For a large workspace (thousands of beads,
 * ~520 issues) bd takes 12-28s to assemble that list — even though the
 * underlying Dolt data is retrievable in <1s. bd's cost scales per-row, so
 * every page load and every proxied request paid the full ~28s. Profiling
 * proved bd itself is the bottleneck (its own CPU time is ~0.4s; the rest is
 * round-trip wait), so the fix is to stop calling it on the hot path.
 *
 * Strategy: stale-while-revalidate.
 *  - Reads return the cached snapshot immediately (sub-millisecond).
 *  - A snapshot older than TTL_MS triggers a background refresh; the read
 *    still returns the stale snapshot rather than blocking — but only up to
 *    MAX_STALE_MS. Past that (e.g. the first read after the app sat idle) the
 *    read waits for the refresh, bounded by STALE_REFRESH_TIMEOUT_MS, so beads
 *    deleted/closed outside this server (bd CLI, agents, other servers) don't
 *    reappear as ghosts (lo-gaas).
 *  - The only blocking call is a true cold miss (no snapshot at all), which
 *    is avoided in practice by warming on server startup and workspace switch.
 *  - Concurrent refreshes for the same workspace are de-duplicated.
 *  - Mutations invalidate via invalidateIssuesCache(), which forces a fresh
 *    refresh even if one is already in flight (dirty flag), so the cache can
 *    never settle on data that predates a mutation.
 */

interface CacheEntry {
  issues: BdIssue[];
  fetchedAt: number;
}

/** A snapshot older than this triggers a background refresh on the next read. */
export const TTL_MS = 30_000;
/** Older than this, a read waits for fresh data instead of serving the snapshot (lo-gaas). */
export const MAX_STALE_MS = 2 * 60_000;
/** Upper bound on that wait — a slow Dolt degrades to the stale snapshot, never a hang. */
export const STALE_REFRESH_TIMEOUT_MS = 5_000;

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<BdIssue[]>>();
/** Workspaces mutated since their current/last refresh started. */
const dirty = new Set<string>();

/**
 * Run a single `bd list --json --all` for the workspace and store the result.
 * Concurrent calls for the same workspace share one bd invocation. If the
 * workspace is marked dirty mid-fetch, a follow-up refresh is queued so the
 * cache cannot settle on data that predates a mutation.
 */
function refresh(workspaceRoot: string, fromMutation = false): Promise<BdIssue[]> {
  const existing = inFlight.get(workspaceRoot);
  if (existing) return existing;

  // This fetch will observe every mutation made up to now.
  dirty.delete(workspaceRoot);

  const promise = (async () => {
    try {
      // Mutation-triggered refreshes go through bd: it's the writer, so it is
      // read-after-write consistent and doesn't open a second Dolt connection
      // that contends with the just-issued write. The fast direct-query path
      // (lo-2h4b) is reserved for the cold miss + background TTL/warm refresh —
      // the actual win — where there is no concurrent write. The fast path
      // returns null on any doubt (no port/db, error, or empty result) so we
      // fall back to bd rather than caching bad data.
      const raw = fromMutation
        ? await bdListAll(workspaceRoot)
        : ((await listAllIssuesFast(workspaceRoot)) ?? (await bdListAll(workspaceRoot)));
      // Single choke point for the served shape: whatever path produced the
      // list, every cached issue carries labels: string[] (lo-357j).
      const issues = raw.map(withNormalizedLabels);
      cache.set(workspaceRoot, { issues, fetchedAt: Date.now() });
      return issues;
    } finally {
      inFlight.delete(workspaceRoot);
      // A mutation landed while this fetch was running — refresh again (via bd,
      // since it's mutation-driven) so the cache reflects it.
      if (dirty.has(workspaceRoot)) {
        void refresh(workspaceRoot, true).catch(() => {});
      }
    }
  })();

  inFlight.set(workspaceRoot, promise);
  return promise;
}

/**
 * Get the full issue list for a workspace, served from cache when possible.
 * A cold miss (no snapshot yet) blocks on a single bd call; every other read
 * returns immediately, even when the snapshot is stale.
 */
export async function getAllIssuesCached(workspaceRoot: string): Promise<BdIssue[]> {
  const entry = cache.get(workspaceRoot);
  if (entry) {
    const age = Date.now() - entry.fetchedAt;
    if (age > MAX_STALE_MS) {
      // Too old to trust (lo-gaas): wait for the refresh, but never longer than
      // the bound — on timeout or failure fall back to the stale snapshot while
      // the refresh keeps running.
      const fresh = refresh(workspaceRoot).catch(() => null);
      const timeout = new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), STALE_REFRESH_TIMEOUT_MS),
      );
      return (await Promise.race([fresh, timeout])) ?? entry.issues;
    }
    if (age > TTL_MS) {
      // Stale: refresh in the background, return the stale snapshot now.
      void refresh(workspaceRoot).catch(() => {});
    }
    return entry.issues;
  }
  // Cold miss: nothing cached — must wait for the first fetch.
  return refresh(workspaceRoot);
}

/**
 * Mark a workspace's cached list as out of date after a mutation
 * (create/update/delete/move). Triggers an immediate background refresh; the
 * stale snapshot keeps serving reads until that refresh completes.
 */
export function invalidateIssuesCache(workspaceRoot: string): void {
  dirty.add(workspaceRoot);
  void refresh(workspaceRoot, true).catch(() => {});
}

/**
 * Pre-populate the cache for a workspace if it has no snapshot yet. Called on
 * server startup and on workspace switch so the first real request never pays
 * the cold-miss cost. No-op if already cached or a fetch is already in flight.
 */
export function warmIssuesCache(workspaceRoot: string): void {
  if (cache.has(workspaceRoot) || inFlight.has(workspaceRoot)) return;
  void refresh(workspaceRoot).catch(() => {});
}
