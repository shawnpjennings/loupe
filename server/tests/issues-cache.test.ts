import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock the bd CLI layer so the cache logic can be tested without a real
// workspace or Dolt server.
vi.mock('../src/services/bd-cli.js', () => ({
  bdListAll: vi.fn(),
}));

import { bdListAll, type BdIssue } from '../src/services/bd-cli.js';
import {
  getAllIssuesCached,
  invalidateIssuesCache,
  warmIssuesCache,
  TTL_MS,
  MAX_STALE_MS,
  STALE_REFRESH_TIMEOUT_MS,
} from '../src/services/issues-cache.js';

const mockBdListAll = vi.mocked(bdListAll);

function issue(id: string): BdIssue {
  return { id, title: id, status: 'open', priority: '2', type: 'task', labels: [] };
}

// Each test uses a distinct workspace key so the module-level cache maps do
// not leak state between tests.
let wsCounter = 0;
function uniqueWs(): string {
  return `/tmp/loupe-cache-test-${Date.now()}-${wsCounter++}`;
}

describe('issues-cache (lo-6ct5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('cold miss fetches via bdListAll and caches the result', async () => {
    const ws = uniqueWs();
    mockBdListAll.mockResolvedValue([issue('a-1')]);

    const result = await getAllIssuesCached(ws);

    expect(result.map((i) => i.id)).toEqual(['a-1']);
    expect(mockBdListAll).toHaveBeenCalledTimes(1);
  });

  it('normalizes missing/null labels to [] on cold and warm reads (lo-357j)', async () => {
    const ws = uniqueWs();
    const raw = [
      { id: 'a-1', title: 'a-1', status: 'open', priority: '2', type: 'task' },
      { id: 'a-2', title: 'a-2', status: 'open', priority: '2', type: 'task', labels: null },
    ] as unknown as BdIssue[];
    mockBdListAll.mockResolvedValue(raw);

    const cold = await getAllIssuesCached(ws);
    expect(cold.map((i) => i.labels)).toEqual([[], []]);
    const warm = await getAllIssuesCached(ws);
    expect(warm.map((i) => i.labels)).toEqual([[], []]);
  });

  it('warm reads return cached data without calling bdListAll again', async () => {
    const ws = uniqueWs();
    mockBdListAll.mockResolvedValue([issue('a-1')]);

    await getAllIssuesCached(ws);
    await getAllIssuesCached(ws);
    await getAllIssuesCached(ws);

    expect(mockBdListAll).toHaveBeenCalledTimes(1);
  });

  it('de-duplicates concurrent cold reads into a single bdListAll call', async () => {
    const ws = uniqueWs();
    let resolveFetch!: (v: BdIssue[]) => void;
    mockBdListAll.mockReturnValue(
      new Promise<BdIssue[]>((r) => {
        resolveFetch = r;
      }),
    );

    const p1 = getAllIssuesCached(ws);
    const p2 = getAllIssuesCached(ws);
    resolveFetch([issue('a-1')]);
    const [r1, r2] = await Promise.all([p1, p2]);

    expect(r1).toBe(r2);
    expect(mockBdListAll).toHaveBeenCalledTimes(1);
  });

  it('invalidate triggers a refresh that the next read observes', async () => {
    const ws = uniqueWs();
    mockBdListAll.mockResolvedValueOnce([issue('a-1')]);
    await getAllIssuesCached(ws);

    mockBdListAll.mockResolvedValueOnce([issue('a-1'), issue('a-2')]);
    invalidateIssuesCache(ws);
    await vi.waitFor(() => expect(mockBdListAll).toHaveBeenCalledTimes(2));

    const after = await getAllIssuesCached(ws);
    expect(after.map((i) => i.id)).toEqual(['a-1', 'a-2']);
  });

  it('a mutation during an in-flight fetch queues a follow-up refresh (dirty flag)', async () => {
    const ws = uniqueWs();

    // First fetch is slow; the mutation lands while it is still in flight.
    let resolveFirst!: (v: BdIssue[]) => void;
    mockBdListAll.mockReturnValueOnce(
      new Promise<BdIssue[]>((r) => {
        resolveFirst = r;
      }),
    );
    const coldRead = getAllIssuesCached(ws);

    mockBdListAll.mockResolvedValueOnce([issue('a-1'), issue('a-2')]);
    invalidateIssuesCache(ws);

    resolveFirst([issue('a-1')]);
    await coldRead;

    // The dirty flag must force a second fetch so the cache cannot settle on
    // data that predates the mutation.
    await vi.waitFor(() => expect(mockBdListAll).toHaveBeenCalledTimes(2));
    const final = await getAllIssuesCached(ws);
    expect(final.map((i) => i.id)).toEqual(['a-1', 'a-2']);
  });

  it('warmIssuesCache populates an empty cache but no-ops once warm', async () => {
    const ws = uniqueWs();
    mockBdListAll.mockResolvedValue([issue('a-1')]);

    warmIssuesCache(ws);
    await vi.waitFor(() => expect(mockBdListAll).toHaveBeenCalledTimes(1));

    warmIssuesCache(ws);
    warmIssuesCache(ws);
    expect(mockBdListAll).toHaveBeenCalledTimes(1);
  });

  describe('max staleness (lo-gaas)', () => {
    afterEach(() => {
      vi.restoreAllMocks();
      vi.useRealTimers();
    });

    /** Seed a snapshot, then move the clock forward by `ageMs`. */
    async function seededAt(ageMs: number, first: BdIssue[]): Promise<string> {
      const ws = uniqueWs();
      const t0 = Date.now();
      vi.spyOn(Date, 'now').mockReturnValue(t0);
      mockBdListAll.mockResolvedValueOnce(first);
      await getAllIssuesCached(ws);
      vi.spyOn(Date, 'now').mockReturnValue(t0 + ageMs);
      return ws;
    }

    it('within TTL: served from cache, no refresh', async () => {
      const ws = await seededAt(TTL_MS - 1, [issue('old')]);
      const r = await getAllIssuesCached(ws);
      expect(r.map((i) => i.id)).toEqual(['old']);
      expect(mockBdListAll).toHaveBeenCalledTimes(1);
    });

    it('stale but within MAX_STALE: stale snapshot returned immediately, refresh in background', async () => {
      const ws = await seededAt(TTL_MS + 1, [issue('old')]);
      mockBdListAll.mockResolvedValueOnce([issue('new')]);
      const r = await getAllIssuesCached(ws);
      expect(r.map((i) => i.id)).toEqual(['old']);
      expect(mockBdListAll).toHaveBeenCalledTimes(2); // background refresh kicked
    });

    it('beyond MAX_STALE: waits for the fresh list (no ghost beads after idle)', async () => {
      const ws = await seededAt(MAX_STALE_MS + 1, [issue('deleted-elsewhere'), issue('kept')]);
      mockBdListAll.mockResolvedValueOnce([issue('kept')]);
      const r = await getAllIssuesCached(ws);
      expect(r.map((i) => i.id)).toEqual(['kept']);
    });

    it('beyond MAX_STALE but the refresh hangs: falls back to the stale snapshot after the bound', async () => {
      const ws = await seededAt(MAX_STALE_MS + 1, [issue('old')]);
      mockBdListAll.mockReturnValueOnce(new Promise<BdIssue[]>(() => {})); // never resolves
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      const pending = getAllIssuesCached(ws);
      await vi.advanceTimersByTimeAsync(STALE_REFRESH_TIMEOUT_MS + 1);
      const r = await pending;
      expect(r.map((i) => i.id)).toEqual(['old']);
    });
  });
});
