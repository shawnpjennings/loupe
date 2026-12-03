import { useState, useEffect, useCallback, useRef } from 'react';
import { listRecentIssues, listAllIssues } from '../lib/api';
import type { RecentIssue } from '../lib/api';

const API_BASE = import.meta.env.VITE_API_BASE || '';
/** Backup poll interval when SSE is live (mutations from bd CLI may not emit daemon events). */
const POLL_INTERVAL = 5_000;

export interface UseBeadsSDKResult {
  issues: RecentIssue[];
  isLive: boolean;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

/**
 * Hook that provides real-time bead data via SSE with polling fallback.
 *
 * 1. On mount, attempts to connect to GET /api/issues/stream (SSE)
 * 2. If SSE connects, listens for bead-update events and refreshes data
 * 3. If SSE fails or emits stream-error, falls back to 15s polling
 * 4. On unmount, cleans up SSE and polling
 */
export function useBeadsSDK(limit = 10, fetchAll = false): UseBeadsSDKResult {
  const [issues, setIssues] = useState<RecentIssue[]>([]);
  const [isLive, setIsLive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /**
   * Saves the editor just made, shown in the list before the server's next list
   * catches up (lo-806o: the List kept the old priority ~3 s after "Saved"). A
   * patch is laid over every fetch that STARTED before it, and dropped once a
   * fetch started after it returns (that one already has the saved values).
   */
  const patchesRef = useRef(new Map<string, { at: number; fields: Partial<RecentIssue> }>());
  const applyPatches = useCallback((list: RecentIssue[], fetchStartedAt: number) => {
    const patches = patchesRef.current;
    for (const [id, p] of patches) {
      if (p.at <= fetchStartedAt) patches.delete(id);
    }
    if (patches.size === 0) return list;
    return list.map((i) => {
      const p = patches.get(i.id);
      return p ? { ...i, ...p.fields } : i;
    });
  }, []);

  const fetchIssues = useCallback(async () => {
    const startedAt = performance.now();
    try {
      const data = fetchAll ? await listAllIssues() : await listRecentIssues(limit);
      setIssues(applyPatches(data.issues, startedAt));
      setError(null);
      setLoading(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load';
      // Keep the last-known-good list on a transient fetch error instead of
      // blanking it — a network blip (e.g. WSL ERR_NETWORK_CHANGED) shouldn't
      // flash "No issues found" over real data. The 5s poll backstop and SSE
      // events recover the list on the next successful fetch. (lo-ngrq)
      setError(msg);
      setLoading(false);
    }
  }, [limit, fetchAll, applyPatches]);

  // Start polling fallback
  const startPolling = useCallback(() => {
    if (pollIntervalRef.current) return; // already polling
    fetchIssues(); // immediate fetch
    pollIntervalRef.current = setInterval(fetchIssues, POLL_INTERVAL);
  }, [fetchIssues]);

  const stopPolling = useCallback(() => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
  }, []);

  // Manual refresh trigger
  const refresh = useCallback(() => {
    fetchIssues();
  }, [fetchIssues]);

  // Always poll as a backup — SSE may be connected but miss bd CLI mutations.
  useEffect(() => {
    startPolling();
    return () => stopPolling();
  }, [startPolling, stopPolling]);

  useEffect(() => {
    const onSaved = (e: Event) => {
      const { id, fields } = (e as CustomEvent<{ id: string; fields: Partial<RecentIssue> }>)
        .detail;
      patchesRef.current.set(id, { at: performance.now(), fields });
      setIssues((prev) => prev.map((i) => (i.id === id ? { ...i, ...fields } : i)));
      void fetchIssues();
    };
    window.addEventListener('loupe:bead-saved', onSaved);
    return () => window.removeEventListener('loupe:bead-saved', onSaved);
  }, [fetchIssues]);

  useEffect(() => {
    const onIssuesChanged = () => {
      void fetchIssues();
    };
    window.addEventListener('loupe:issues-changed', onIssuesChanged);
    return () => window.removeEventListener('loupe:issues-changed', onIssuesChanged);
  }, [fetchIssues]);

  useEffect(() => {
    let mounted = true;

    // Try SSE connection
    const sseUrl = `${API_BASE}/api/issues/stream`;
    const es = new EventSource(sseUrl);
    eventSourceRef.current = es;

    es.addEventListener('connected', () => {
      if (!mounted) return;
      setIsLive(true);
      // Do an initial fetch since SSE only sends change events
      fetchIssues();
    });

    es.addEventListener('bead-update', () => {
      if (!mounted) return;
      // Refresh the issue list on any bead change
      fetchIssues();
    });

    // An image was pushed to POST /api/canvas/ingest (e.g. Flameshot). Re-emit
    // it as a window event so the canvas can drop it on, decoupled from the
    // list-data concern this hook owns.
    es.addEventListener('canvas-image', (e: MessageEvent) => {
      if (!mounted) return;
      try {
        const { dataUrl } = JSON.parse(e.data) as { dataUrl?: unknown };
        if (typeof dataUrl === 'string') {
          window.dispatchEvent(new CustomEvent('loupe:canvas-image', { detail: { dataUrl } }));
        }
      } catch {
        // Ignore malformed frames.
      }
    });

    es.addEventListener('stream-error', () => {
      if (!mounted) return;
      // Server signaled SSE is unavailable — fall back to polling
      setIsLive(false);
      es.close();
      startPolling();
    });

    es.onerror = () => {
      if (!mounted) return;
      // SSE connection failed — fall back to polling
      setIsLive(false);
      es.close();
      startPolling();
    };

    return () => {
      mounted = false;
      es.close();
      eventSourceRef.current = null;
    };
  }, [fetchIssues]); // eslint-disable-line react-hooks/exhaustive-deps

  return { issues, isLive, loading, error, refresh };
}
