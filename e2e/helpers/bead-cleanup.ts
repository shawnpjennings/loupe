import type { APIRequestContext } from '@playwright/test';
import { test } from '../fixtures';
import { bdDeleteTestBead } from './bd-helpers';

/**
 * Shared test-bead cleanup so specs can't forget teardown (lo-fnxh).
 *
 * Call once at the top of a describe block. It registers an afterAll that
 * deletes every bead id pushed into the returned registry array, and returns
 * that array. Pair it with createTrackedBead, which pushes ids for you:
 *
 *   const beads = useBeadCleanup(WORKSPACE_ROOT);
 *   ...
 *   const id = await createTrackedBead(request, BASE_URL, fields, beads);
 */
export function useBeadCleanup(workspaceRoot: string): string[] {
  const ids: string[] = [];
  test.afterAll(async () => {
    for (const id of ids) {
      await bdDeleteTestBead(id, workspaceRoot);
    }
  });
  return ids;
}

/**
 * Create a bead via POST /api/issues and auto-register its id for afterAll
 * cleanup (see useBeadCleanup). Returns the new bead id.
 */
export async function createTrackedBead(
  request: APIRequestContext,
  baseURL: string,
  fields: Record<string, unknown>,
  registry: string[],
): Promise<string> {
  const resp = await request.post(`${baseURL}/api/issues`, { data: fields });
  if (!resp.ok()) {
    throw new Error(`createTrackedBead: POST /api/issues failed (${resp.status()})`);
  }
  const body = (await resp.json()) as { id: string };
  registry.push(body.id);
  return body.id;
}
