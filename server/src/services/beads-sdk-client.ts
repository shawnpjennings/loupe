import { BeadsClient, watchMutations } from '@herbcaudill/beads-sdk';
import type { Issue, MutationEvent, ListFilter } from '@herbcaudill/beads-sdk';
import { loadGlobalWorkspaces } from './workspace.js';
import { basename } from 'node:path';

// Cache connected BeadsClient instances per workspace root
const clientCache = new Map<string, BeadsClient>();

/**
 * Get or create a cached, connected BeadsClient for a workspace.
 */
export async function getBeadsClient(workspaceRoot: string): Promise<BeadsClient> {
  const existing = clientCache.get(workspaceRoot);
  if (existing && existing.isConnected()) return existing;

  const client = new BeadsClient();
  await client.connect(workspaceRoot);
  clientCache.set(workspaceRoot, client);
  return client;
}

/**
 * List beads for a workspace via beads-sdk.
 */
export async function listBeads(workspaceRoot: string, filter?: ListFilter): Promise<Issue[]> {
  const client = await getBeadsClient(workspaceRoot);
  return client.list(filter);
}

/**
 * Get a single bead by ID via beads-sdk.
 */
export async function getBeadById(workspaceRoot: string, id: string): Promise<Issue | null> {
  try {
    const client = await getBeadsClient(workspaceRoot);
    return await client.show(id);
  } catch {
    return null;
  }
}

/**
 * Get alive workspaces. Falls back to global registry.
 */
export async function getAliveWorkspaces(): Promise<{ path: string; name: string }[]> {
  // Fallback: read from global registry (beads-sdk's getAliveWorkspaces may not be reliable)
  const paths = loadGlobalWorkspaces();
  return paths.map((p) => ({ path: p, name: basename(p) }));
}

/**
 * Subscribe to change events on a workspace. Returns a cleanup function.
 * Uses beads-sdk's BeadsClient.onChange() which polls for changes.
 */
export async function subscribeToChanges(
  workspaceRoot: string,
  callback: () => void,
): Promise<() => void> {
  const client = await getBeadsClient(workspaceRoot);
  return client.onChange(callback);
}

/**
 * Watch for mutation events from the beads daemon.
 * Returns a cleanup function. Throws if daemon not running.
 */
export function watchBeadMutations(
  onMutation: (event: MutationEvent) => void,
  cwd?: string,
): () => void {
  return watchMutations(onMutation, cwd ? { workspacePath: cwd } : undefined);
}
