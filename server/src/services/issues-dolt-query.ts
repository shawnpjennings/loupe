import mysql from 'mysql2/promise';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BdIssue } from './bd-cli.js';

/**
 * Direct Dolt SQL path for the full issue list (lo-2h4b).
 *
 * `bd list --json --all` is 15-28s on a 500+ issue workspace — pure bd-CLI
 * per-row overhead; the same data is retrievable from Dolt in <1s. This service
 * runs that read directly via mysql2 so the cold path of /api/issues/all (cache
 * miss + background refresh) no longer pays the bd tax.
 *
 * Safety (see issues-cache.ts): this returns null on ANY doubt — no port, no
 * database, connection failure, query error, OR an empty result — so the caller
 * falls back to `bdListAll`. The empty-result guard is critical: a stale/empty
 * Dolt server (wrong port) must never let the cache settle on [] and blank the
 * UI. Worst case is "same as today (bd CLI)", never wrong data.
 */

/** Issue types bd hides from the default list (infra/agent/messaging). */
const HIDDEN_ISSUE_TYPES = ['gate', 'agent', 'rig', 'role', 'message'] as const;

interface BeadsMetadata {
  dolt_server_port?: number;
  dolt_database?: string;
}

function readMetadata(workspaceRoot: string): BeadsMetadata {
  try {
    return JSON.parse(
      readFileSync(join(workspaceRoot, '.beads', 'metadata.json'), 'utf-8'),
    ) as BeadsMetadata;
  } catch {
    return {};
  }
}

/**
 * Resolve the Dolt port the same way bd does — from .beads/config.yaml's
 * `dolt.port` — falling back to metadata.json's dolt_server_port. (These can
 * drift; config.yaml is what bd actually connects to, so prefer it.)
 */
function resolvePort(workspaceRoot: string): number | null {
  try {
    const cfg = readFileSync(join(workspaceRoot, '.beads', 'config.yaml'), 'utf-8');
    const m = cfg.match(/^dolt\.port:\s*(\d+)/m);
    if (m) return Number(m[1]);
  } catch {
    /* fall through */
  }
  const port = readMetadata(workspaceRoot).dolt_server_port;
  return typeof port === 'number' ? port : null;
}

/** bd stores datetimes as UTC; with dateStrings we get "YYYY-MM-DD HH:MM:SS". */
function toIso(v: unknown): string | null {
  if (typeof v !== 'string' || v.length === 0) return null;
  return `${v.replace(' ', 'T')}Z`;
}

interface IssueRow {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: number;
  issue_type: string;
  owner: string | null;
  created_at: string | null;
  updated_at: string | null;
}

/**
 * Fast path for the full issue list. Returns BdIssue-shaped rows matching what
 * `bdListAll` produces for the fields /api/issues/all consumers read, or null
 * to signal the caller to fall back to the bd CLI.
 */
export async function listAllIssuesFast(workspaceRoot: string): Promise<BdIssue[] | null> {
  const port = resolvePort(workspaceRoot);
  const { dolt_database: database } = readMetadata(workspaceRoot);
  if (!port || !database) return null; // embedded-mode / unknown → bd CLI

  let conn: mysql.Connection | null = null;
  try {
    conn = await mysql.createConnection({
      host: '127.0.0.1',
      port,
      user: 'root',
      password: '',
      database,
      // Short timeout: a reachable workspace connects in <100ms. If a
      // workspace's configured port is wrong/unreachable (common across
      // non-active workspaces in metadata polls), fail fast and fall back to bd
      // rather than stalling the caller.
      connectTimeout: 750,
      dateStrings: true,
    });

    const placeholders = HIDDEN_ISSUE_TYPES.map(() => '?').join(', ');
    const [rows] = await conn.query(
      `SELECT id, title, description, status, priority, issue_type, owner, created_at, updated_at
         FROM issues
        WHERE (is_template IS NULL OR is_template = 0)
          AND (ephemeral IS NULL OR ephemeral = 0)
          AND issue_type NOT IN (${placeholders})
        ORDER BY created_at DESC`,
      [...HIDDEN_ISSUE_TYPES],
    );
    const issueRows = rows as IssueRow[];

    // Empty result from the fast path is treated as "untrustworthy" (likely a
    // stale/wrong Dolt server) → fall back to bd rather than cache [].
    if (issueRows.length === 0) return null;

    const [labelRows] = await conn.query('SELECT issue_id, label FROM labels');
    const labelsById = new Map<string, string[]>();
    for (const lr of labelRows as { issue_id: string; label: unknown }[]) {
      // A NULL/non-string label must not leak into labels: string[] (lo-357j).
      if (typeof lr.label !== 'string') continue;
      const list = labelsById.get(lr.issue_id) ?? [];
      list.push(lr.label);
      labelsById.set(lr.issue_id, list);
    }

    // Parent-child edges → real parent id per child (lo-4g5f). bd list --json
    // surfaces this, but the direct query must join the dependencies table.
    // Defensive: a schema mismatch must not blank the whole issues fetch.
    const parentById = new Map<string, string>();
    try {
      const [depRows] = await conn.query(
        "SELECT issue_id, depends_on_id FROM dependencies WHERE type = 'parent-child'",
      );
      for (const d of depRows as { issue_id: string; depends_on_id: string }[]) {
        parentById.set(d.issue_id, d.depends_on_id);
      }
    } catch {
      /* no/renamed dependencies table → fall back to dotted-ID inference downstream */
    }

    return issueRows.map((r) => ({
      id: r.id,
      title: r.title,
      // bd omits empty description (returns undefined) — mirror that.
      description: r.description || undefined,
      status: r.status,
      priority: r.priority,
      issue_type: r.issue_type,
      // bd omits owner when empty/null (returns undefined) — mirror that
      // exactly (|| also catches the empty-string case the DB stores).
      owner: r.owner || undefined,
      created_at: toIso(r.created_at),
      updated_at: toIso(r.updated_at),
      labels: labelsById.get(r.id) ?? [],
      parent: parentById.get(r.id) ?? null,
    })) as unknown as BdIssue[];
  } catch {
    return null; // connection/query failure → bd CLI
  } finally {
    if (conn) await conn.end().catch(() => {});
  }
}
