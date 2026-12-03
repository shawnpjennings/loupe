/**
 * Per-key cache with single-flight coalescing (lo-6k1h).
 *
 * - Concurrent `get`s for the same key share one in-flight call instead of each
 *   spawning their own (a slow Dolt used to pile up 14 identical `bd` procs).
 * - Results that pass `shouldCache` are served from memory until `ttlMs`.
 * - `invalidate` drops entries; a call already in flight when its key is
 *   invalidated still answers its own callers but never repopulates the cache.
 */
export interface SingleFlightCache<T> {
  get(key: string, fn: () => Promise<T>): Promise<T>;
  invalidate(key?: string): void;
}

export function createSingleFlightCache<T>(opts: {
  ttlMs: number;
  shouldCache: (value: T) => boolean;
  now?: () => number;
}): SingleFlightCache<T> {
  const now = opts.now ?? Date.now;
  const cached = new Map<string, { value: T; at: number }>();
  const inFlight = new Map<string, Promise<T>>();
  /** Bumped per key on invalidate so stale in-flight results are discarded. */
  const generation = new Map<string, number>();
  let globalGeneration = 0;

  const genOf = (key: string) => `${globalGeneration}:${generation.get(key) ?? 0}`;

  return {
    get(key, fn) {
      const hit = cached.get(key);
      if (hit && now() - hit.at < opts.ttlMs) return Promise.resolve(hit.value);

      const pending = inFlight.get(key);
      if (pending) return pending;

      const startedGen = genOf(key);
      const call = fn()
        .then((value) => {
          if (genOf(key) === startedGen && opts.shouldCache(value)) {
            cached.set(key, { value, at: now() });
          }
          return value;
        })
        .finally(() => {
          if (inFlight.get(key) === call) inFlight.delete(key);
        });
      inFlight.set(key, call);
      return call;
    },

    invalidate(key) {
      if (key === undefined) {
        cached.clear();
        inFlight.clear();
        globalGeneration += 1;
        return;
      }
      cached.delete(key);
      inFlight.delete(key);
      generation.set(key, (generation.get(key) ?? 0) + 1);
    },
  };
}
