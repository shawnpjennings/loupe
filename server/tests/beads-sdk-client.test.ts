import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the beads-sdk module
vi.mock('@herbcaudill/beads-sdk', () => {
  const mockClient = {
    connect: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn().mockResolvedValue(undefined),
    isConnected: vi.fn().mockReturnValue(true),
    list: vi.fn().mockResolvedValue([]),
    show: vi.fn().mockResolvedValue({ id: 'lo-test', title: 'Test' }),
    onChange: vi.fn().mockReturnValue(() => {}),
  };

  return {
    // Called with `new`: Vitest 4+ needs a function (not an arrow) implementation (lo-j7n4).
    BeadsClient: vi.fn(function () {
      return mockClient;
    }),
    watchMutations: vi.fn().mockReturnValue(() => {}),
    getAliveWorkspaces: vi.fn().mockResolvedValue([]),
    __mockClient: mockClient,
  };
});

// Mock workspace service
vi.mock('../src/services/workspace.js', () => ({
  loadGlobalWorkspaces: vi.fn().mockReturnValue(['/home/test/project1', '/home/test/project2']),
}));

import { BeadsClient, watchMutations, __mockClient } from '@herbcaudill/beads-sdk';
import {
  getBeadsClient,
  listBeads,
  getAliveWorkspaces,
  watchBeadMutations,
} from '../src/services/beads-sdk-client.js';

const mockClient = __mockClient as Record<string, ReturnType<typeof vi.fn>>;

describe('beads-sdk-client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Clear the client cache between tests
    // We need to clear the module-level cache, but since it's a Map,
    // we test behavior indirectly
  });

  describe('getBeadsClient', () => {
    it('returns a BeadsClient instance for a valid workspace path', async () => {
      const client = await getBeadsClient('/home/test/workspace');
      expect(client).toBeDefined();
      expect(BeadsClient).toHaveBeenCalled();
      expect(mockClient.connect).toHaveBeenCalledWith('/home/test/workspace');
    });

    it('returns the same cached instance on repeated calls for the same path', async () => {
      mockClient.isConnected.mockReturnValue(true);
      const client1 = await getBeadsClient('/home/test/cached-workspace');
      const client2 = await getBeadsClient('/home/test/cached-workspace');
      expect(client1).toBe(client2);
      // connect should only be called once for this path
      const connectCalls = mockClient.connect.mock.calls.filter(
        (call: unknown[]) => call[0] === '/home/test/cached-workspace',
      );
      expect(connectCalls).toHaveLength(1);
    });

    it('returns a client even if Dolt port is unreachable (SDK handles fallback)', async () => {
      // The BeadsClient constructor + connect handles fallback internally
      // We just verify it doesn't throw
      mockClient.connect.mockResolvedValue(undefined);
      const client = await getBeadsClient('/home/test/unreachable');
      expect(client).toBeDefined();
    });
  });

  describe('listBeads', () => {
    it('returns an array of issues', async () => {
      const mockIssues = [
        { id: 'lo-abc', title: 'Test Issue', status: 'open' },
        { id: 'lo-def', title: 'Another Issue', status: 'closed' },
      ];
      mockClient.list.mockResolvedValue(mockIssues);

      const result = await listBeads('/home/test/workspace');
      expect(result).toEqual(mockIssues);
      expect(mockClient.list).toHaveBeenCalled();
    });
  });

  describe('getAliveWorkspaces', () => {
    it('returns workspaces from registry fallback', async () => {
      const result = await getAliveWorkspaces();
      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ path: '/home/test/project1', name: 'project1' });
      expect(result[1]).toEqual({ path: '/home/test/project2', name: 'project2' });
    });
  });

  describe('watchBeadMutations', () => {
    it('calls watchMutations from SDK and returns cleanup function', () => {
      const mockCallback = vi.fn();
      const mockCleanup = vi.fn();
      (watchMutations as ReturnType<typeof vi.fn>).mockReturnValue(mockCleanup);

      const cleanup = watchBeadMutations(mockCallback, '/home/test/workspace');
      expect(watchMutations).toHaveBeenCalledWith(mockCallback, {
        workspacePath: '/home/test/workspace',
      });
      expect(cleanup).toBe(mockCleanup);
    });
  });
});
