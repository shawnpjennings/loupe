import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';

// lo-hy9v — bd's "missing bead" wording drifted ("no issue found matching"),
// so GET /api/issues/:id fell through to 503 for a deleted bead. The match is
// now one shared, case-insensitive helper; real backend failures stay 5xx.

vi.mock('../src/services/bd-cli.js', () => ({
  bdAddDep: vi.fn(),
  bdCreate: vi.fn(),
  bdDelete: vi.fn(),
  bdHealthCheck: vi.fn(),
  bdListRecent: vi.fn(),
  bdMove: vi.fn(),
  MoveTargetNotFoundError: class MoveTargetNotFoundError extends Error {},
  bdShowJson: vi.fn(),
  bdUpdate: vi.fn(),
  bdChildren: vi.fn(),
}));

vi.mock('../src/services/active-workspace.js', () => ({
  getActiveWorkspace: vi.fn(() => ({
    root: '/tmp/lo-hy9v-fake-ws',
    config: { screenshotDir: 'docs/ticket_images' },
  })),
}));

import { isBeadNotFoundError } from '../src/services/bd-errors.js';
import { bdShowJson, bdUpdate, bdDelete, bdMove } from '../src/services/bd-cli.js';
import issuesRouter from '../src/routes/issues.js';

const BD_NOT_FOUND_WORDINGS = [
  // bd 1.0.x `bd show` (stderr, via runBd)
  'bd show failed: Error fetching lo-zz: no issue found matching "lo-zz"',
  // bd 1.0.x `bd show --json` stdout payload
  'no issues found matching the provided IDs',
  // bd 1.0.x `bd update`
  'bd update failed: Error resolving lo-zz: no issue found matching "lo-zz"',
  // bd 1.0.x `bd dep add`
  'bd dep failed: Error: resolving issue ID lo-zz: no issue found matching "lo-zz"',
  // bd 1.0.x `bd delete --force`
  'bd delete failed: Error: issue lo-zz not found',
  // Loupe's own bdShowJson empty-result error
  'Bead not found: lo-zz',
  // older bd wordings the route used to match
  'No issue found with id lo-zz',
  'issue not found',
];

const REAL_FAILURES = [
  'bd show failed: Error: failed to connect to dolt server at 127.0.0.1:3307: connection refused',
  'bd show failed: Error 1146: table not found: issues',
  'bd CLI not found (tried "bd"). Install beads or set BD_BIN in .env',
  'bd show failed: database not found: beads_lo',
  'Unknown error',
  'bd init failed: no issue prefix configured',
];

describe('isBeadNotFoundError (lo-hy9v)', () => {
  it.each(BD_NOT_FOUND_WORDINGS)('treats %j as not-found', (msg) => {
    expect(isBeadNotFoundError(msg)).toBe(true);
  });

  it.each(REAL_FAILURES)('does NOT treat %j as not-found', (msg) => {
    expect(isBeadNotFoundError(msg)).toBe(false);
  });

  it('is case-insensitive', () => {
    expect(isBeadNotFoundError('NO ISSUE FOUND MATCHING "lo-zz"')).toBe(true);
  });
});

function createApp(): express.Express {
  const app = express();
  app.use(express.json());
  app.use('/api/issues', issuesRouter);
  return app;
}

async function call(
  app: express.Express,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close();
        reject(new Error('no address'));
        return;
      }
      fetch(`http://127.0.0.1:${addr.port}${path}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
        .then(async (res) => {
          const json = (await res.json()) as Record<string, unknown>;
          server.close();
          resolve({ status: res.status, body: json });
        })
        .catch((err) => {
          server.close();
          reject(err);
        });
    });
  });
}

describe('issues routes map bd not-found to 404 (lo-hy9v)', () => {
  let app: express.Express;
  beforeEach(() => {
    vi.mocked(bdShowJson).mockReset();
    vi.mocked(bdUpdate).mockReset();
    vi.mocked(bdDelete).mockReset();
    vi.mocked(bdMove).mockReset();
    app = createApp();
  });

  it('GET /:id → 404 "Bead not found" for bd\'s current "no issue found matching" text', async () => {
    vi.mocked(bdShowJson).mockRejectedValue(
      new Error('bd show failed: Error fetching lo-gone: no issue found matching "lo-gone"'),
    );
    const res = await call(app, 'GET', '/api/issues/lo-gone');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Bead not found');
  });

  it('GET /:id → still 503 for a real bd/Dolt failure', async () => {
    vi.mocked(bdShowJson).mockRejectedValue(
      new Error('bd show failed: Error 1146: table not found: issues'),
    );
    const res = await call(app, 'GET', '/api/issues/lo-abc');
    expect(res.status).toBe(503);
    expect(res.body.error).toBe('Failed to fetch bead');
  });

  it('GET /:id → 503 (not 404) when the bd CLI itself is missing', async () => {
    vi.mocked(bdShowJson).mockRejectedValue(
      new Error('bd CLI not found (tried "bd"). Install beads or set BD_BIN in .env'),
    );
    const res = await call(app, 'GET', '/api/issues/lo-abc');
    expect(res.status).toBe(503);
  });

  it('PUT /:id → 404 for bd update\'s "no issue found matching" text', async () => {
    vi.mocked(bdUpdate).mockRejectedValue(
      new Error('bd update failed: Error resolving lo-gone: no issue found matching "lo-gone"'),
    );
    const res = await call(app, 'PUT', '/api/issues/lo-gone', { title: 'x' });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Bead not found');
  });

  it('PUT /:id → still 500 for a real failure', async () => {
    vi.mocked(bdUpdate).mockRejectedValue(new Error('bd update failed: connection refused'));
    const res = await call(app, 'PUT', '/api/issues/lo-abc', { title: 'x' });
    expect(res.status).toBe(500);
  });

  it('DELETE /:id → 404 for bd delete\'s "issue <id> not found" text', async () => {
    vi.mocked(bdDelete).mockRejectedValue(
      new Error('bd delete failed: Error: issue lo-gone not found'),
    );
    const res = await call(app, 'DELETE', '/api/issues/lo-gone');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Bead not found');
  });

  it('DELETE /:id → still 500 for a real failure', async () => {
    vi.mocked(bdDelete).mockRejectedValue(new Error('bd delete failed: connection refused'));
    const res = await call(app, 'DELETE', '/api/issues/lo-abc');
    expect(res.status).toBe(500);
  });

  it('POST /:id/export → 404 for a missing bead', async () => {
    vi.mocked(bdShowJson).mockRejectedValue(
      new Error('bd show failed: Error fetching lo-gone: no issue found matching "lo-gone"'),
    );
    const res = await call(app, 'POST', '/api/issues/lo-gone/export');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Bead not found');
  });

  it('POST /:id/export → still 500 when bd CLI is missing', async () => {
    vi.mocked(bdShowJson).mockRejectedValue(new Error('bd CLI not found (tried "bd").'));
    const res = await call(app, 'POST', '/api/issues/lo-abc/export');
    expect(res.status).toBe(500);
  });

  it('POST /:id/move → 404 for a missing bead', async () => {
    vi.mocked(bdMove).mockRejectedValue(
      new Error('bd move failed: Error resolving lo-gone: no issue found matching "lo-gone"'),
    );
    const res = await call(app, 'POST', '/api/issues/lo-gone/move', { to_path: '/tmp/other' });
    expect(res.status).toBe(404);
  });

  it('POST /:id/move → 500 (not 404) when the bd CLI itself is missing', async () => {
    vi.mocked(bdMove).mockRejectedValue(new Error('bd CLI not found (tried "bd").'));
    const res = await call(app, 'POST', '/api/issues/lo-abc/move', { to_path: '/tmp/other' });
    expect(res.status).toBe(500);
  });
});
