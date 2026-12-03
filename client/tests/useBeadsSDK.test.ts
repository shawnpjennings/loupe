import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

vi.mock('../src/lib/api', () => ({
  listAllIssues: vi.fn(),
  listRecentIssues: vi.fn(),
}));

import { listAllIssues } from '../src/lib/api';
import { useBeadsSDK } from '../src/hooks/useBeadsSDK';
import type { RecentIssue } from '../src/lib/api';

/** Minimal EventSource stub (jsdom has none). Never auto-fires events. */
class FakeEventSource {
  url: string;
  onerror: ((this: EventSource, ev: Event) => void) | null = null;
  constructor(url: string) {
    this.url = url;
  }
  addEventListener(): void {}
  removeEventListener(): void {}
  close(): void {}
}

const ISSUE: RecentIssue = {
  id: 'lo-1',
  title: 'A',
  status: 'open',
  priority: '2',
  type: 'task',
  labels: [],
};

describe('useBeadsSDK (lo-ngrq)', () => {
  beforeEach(() => {
    vi.stubGlobal('EventSource', FakeEventSource);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps the last-known-good list when a later fetch fails (no blanking)', async () => {
    (listAllIssues as Mock).mockResolvedValue({ issues: [ISSUE] });
    const { result } = renderHook(() => useBeadsSDK(10, true));

    await waitFor(() => expect(result.current.issues).toHaveLength(1));
    expect(result.current.error).toBeNull();

    // A subsequent fetch fails (transient network error).
    (listAllIssues as Mock).mockRejectedValue(new Error('NetworkError: ERR_NETWORK_CHANGED'));
    await act(async () => {
      result.current.refresh();
    });

    await waitFor(() => expect(result.current.error).toContain('NetworkError'));
    // The list is NOT blanked — still showing the last good data.
    expect(result.current.issues).toHaveLength(1);
    expect(result.current.issues[0].id).toBe('lo-1');
  });

  it('recovers the list on a later successful fetch after a failed one', async () => {
    (listAllIssues as Mock).mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useBeadsSDK(10, true));

    await waitFor(() => expect(result.current.error).toContain('boom'));
    expect(result.current.issues).toHaveLength(0);

    (listAllIssues as Mock).mockResolvedValue({ issues: [ISSUE] });
    await act(async () => {
      result.current.refresh();
    });

    await waitFor(() => expect(result.current.issues).toHaveLength(1));
    expect(result.current.error).toBeNull();
  });
});
