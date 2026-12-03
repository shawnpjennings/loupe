import { describe, it, expect, vi } from 'vitest';
import { createSingleFlightCache } from '../src/services/single-flight-cache.js';

/** A controllable async fn: each call returns a promise we resolve by hand. */
function deferredFn<T>() {
  const pending: Array<(v: T) => void> = [];
  const fn = vi.fn(
    () =>
      new Promise<T>((resolve) => {
        pending.push(resolve);
      }),
  );
  return { fn, resolveNext: (v: T) => pending.shift()?.(v) };
}

describe('createSingleFlightCache [lo-6k1h]', () => {
  it('concurrent callers for the same key share ONE in-flight call', async () => {
    const { fn, resolveNext } = deferredFn<string>();
    const cache = createSingleFlightCache<string>({ ttlMs: 60_000, shouldCache: () => true });
    const calls = Array.from({ length: 14 }, () => cache.get('ws', fn));
    expect(fn).toHaveBeenCalledTimes(1);
    resolveNext('ok');
    expect(await Promise.all(calls)).toEqual(Array(14).fill('ok'));
  });

  it('a cacheable result is served from cache until the TTL expires', async () => {
    let now = 1_000;
    const fn = vi.fn(async () => 'ok');
    const cache = createSingleFlightCache<string>({
      ttlMs: 5_000,
      shouldCache: () => true,
      now: () => now,
    });
    await cache.get('ws', fn);
    now += 4_999;
    await cache.get('ws', fn);
    expect(fn).toHaveBeenCalledTimes(1);
    now += 2;
    await cache.get('ws', fn);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('results rejected by shouldCache are not cached (but still single-flight)', async () => {
    const fn = vi.fn(async () => 'unhealthy');
    const cache = createSingleFlightCache<string>({
      ttlMs: 60_000,
      shouldCache: (v) => v === 'healthy',
    });
    await cache.get('ws', fn);
    await cache.get('ws', fn);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('keys are independent', async () => {
    const fn = vi.fn(async () => 'ok');
    const cache = createSingleFlightCache<string>({ ttlMs: 60_000, shouldCache: () => true });
    await cache.get('a', fn);
    await cache.get('b', fn);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('invalidate(key) and invalidate() force a fresh call', async () => {
    const fn = vi.fn(async () => 'ok');
    const cache = createSingleFlightCache<string>({ ttlMs: 60_000, shouldCache: () => true });
    await cache.get('a', fn);
    cache.invalidate('a');
    await cache.get('a', fn);
    expect(fn).toHaveBeenCalledTimes(2);
    await cache.get('b', fn);
    cache.invalidate();
    await cache.get('a', fn);
    await cache.get('b', fn);
    expect(fn).toHaveBeenCalledTimes(5);
  });

  it('a rejected call is shared by its concurrent callers, then retried fresh', async () => {
    let fail = true;
    const fn = vi.fn(async () => {
      if (fail) throw new Error('dolt slow');
      return 'ok';
    });
    const cache = createSingleFlightCache<string>({ ttlMs: 60_000, shouldCache: () => true });
    const results = await Promise.allSettled([cache.get('ws', fn), cache.get('ws', fn)]);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(fn).toHaveBeenCalledTimes(1);
    fail = false;
    expect(await cache.get('ws', fn)).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('invalidate during an in-flight call does not let the stale result repopulate', async () => {
    const { fn, resolveNext } = deferredFn<string>();
    const cache = createSingleFlightCache<string>({ ttlMs: 60_000, shouldCache: () => true });
    const first = cache.get('ws', fn);
    cache.invalidate('ws');
    resolveNext('stale');
    await first;
    const second = cache.get('ws', fn);
    expect(fn).toHaveBeenCalledTimes(2);
    resolveNext('fresh');
    expect(await second).toBe('fresh');
  });
});
