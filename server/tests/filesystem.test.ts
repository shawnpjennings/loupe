import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';

// We test the route handler via supertest-style approach,
// but since we don't have supertest, we'll test the logic directly
// by importing the filesystem module's resolvePath and calling the handler.
// Instead, let's test via a lightweight Express app.

import express from 'express';
import filesystemRouter from '../src/routes/filesystem.js';

function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/filesystem', filesystemRouter);
  return app;
}

function createTempDir(): string {
  const dir = join(tmpdir(), `loupe-fs-test-${randomUUID()}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

// Simple test helper that makes a request to the Express app
async function get(app: express.Express, path: string): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close();
        reject(new Error('Could not get server address'));
        return;
      }
      const url = `http://127.0.0.1:${addr.port}${path}`;
      fetch(url)
        .then(async (res) => {
          const body = await res.json();
          server.close();
          resolve({ status: res.status, body: body as Record<string, unknown> });
        })
        .catch((err) => {
          server.close();
          reject(err);
        });
    });
  });
}

describe('GET /api/filesystem/browse', () => {
  let tempDir: string;
  let app: express.Express;

  beforeEach(() => {
    tempDir = createTempDir();
    app = createApp();
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('lists subdirectories at a given path', async () => {
    mkdirSync(join(tempDir, 'alpha'));
    mkdirSync(join(tempDir, 'beta'));
    writeFileSync(join(tempDir, 'file.txt'), 'hello');

    const { status, body } = await get(app, `/api/filesystem/browse?path=${encodeURIComponent(tempDir)}`);
    expect(status).toBe(200);
    expect(body.path).toBe(tempDir);
    expect(body.parent).toBeTruthy();

    const entries = body.entries as Array<{ name: string; path: string; hasBeads: boolean }>;
    const names = entries.map((e) => e.name);
    expect(names).toContain('alpha');
    expect(names).toContain('beta');
    // file.txt should NOT appear (only directories)
    expect(names).not.toContain('file.txt');
  });

  it('annotates directories that have .beads/', async () => {
    mkdirSync(join(tempDir, 'has-beads', '.beads'), { recursive: true });
    mkdirSync(join(tempDir, 'no-beads'));

    const { status, body } = await get(app, `/api/filesystem/browse?path=${encodeURIComponent(tempDir)}`);
    expect(status).toBe(200);

    const entries = body.entries as Array<{ name: string; hasBeads: boolean }>;
    const hasBeadsEntry = entries.find((e) => e.name === 'has-beads');
    const noBeadsEntry = entries.find((e) => e.name === 'no-beads');

    expect(hasBeadsEntry?.hasBeads).toBe(true);
    expect(noBeadsEntry?.hasBeads).toBe(false);
  });

  it('sorts BEADS workspaces before non-BEADS alphabetically', async () => {
    mkdirSync(join(tempDir, 'zzz-beads', '.beads'), { recursive: true });
    mkdirSync(join(tempDir, 'aaa-no-beads'));
    mkdirSync(join(tempDir, 'bbb-beads', '.beads'), { recursive: true });

    const { status, body } = await get(app, `/api/filesystem/browse?path=${encodeURIComponent(tempDir)}`);
    expect(status).toBe(200);

    const entries = body.entries as Array<{ name: string; hasBeads: boolean }>;
    const names = entries.map((e) => e.name);

    // BEADS first (alphabetical among themselves), then non-BEADS
    expect(names).toEqual(['bbb-beads', 'zzz-beads', 'aaa-no-beads']);
  });

  it('filters out hidden directories (starting with .)', async () => {
    mkdirSync(join(tempDir, '.hidden'));
    mkdirSync(join(tempDir, 'visible'));

    const { status, body } = await get(app, `/api/filesystem/browse?path=${encodeURIComponent(tempDir)}`);
    expect(status).toBe(200);

    const entries = body.entries as Array<{ name: string }>;
    const names = entries.map((e) => e.name);
    expect(names).not.toContain('.hidden');
    expect(names).toContain('visible');
  });

  it('returns parent directory path', async () => {
    const child = join(tempDir, 'child');
    mkdirSync(child);

    const { status, body } = await get(app, `/api/filesystem/browse?path=${encodeURIComponent(child)}`);
    expect(status).toBe(200);
    expect(body.parent).toBe(tempDir);
  });

  it('returns 404 for non-existent directory', async () => {
    const fake = join(tempDir, 'does-not-exist');
    const { status, body } = await get(app, `/api/filesystem/browse?path=${encodeURIComponent(fake)}`);
    expect(status).toBe(404);
    expect(body.error).toBe('Directory not found');
  });

  it('returns 400 for a file path (not a directory)', async () => {
    const filePath = join(tempDir, 'file.txt');
    writeFileSync(filePath, 'content');

    const { status, body } = await get(app, `/api/filesystem/browse?path=${encodeURIComponent(filePath)}`);
    expect(status).toBe(400);
    expect(body.error).toBe('Path is not a directory');
  });

  it('returns empty entries for empty directory', async () => {
    const { status, body } = await get(app, `/api/filesystem/browse?path=${encodeURIComponent(tempDir)}`);
    expect(status).toBe(200);

    const entries = body.entries as Array<{ name: string }>;
    expect(entries).toEqual([]);
  });

  it('defaults to ~/projects or ~ when no path specified', async () => {
    const { status, body } = await get(app, '/api/filesystem/browse');
    expect(status).toBe(200);
    // Should return some valid path (either ~/projects or ~)
    expect(body.path).toBeTruthy();
    expect(typeof body.path).toBe('string');
    expect(Array.isArray(body.entries)).toBe(true);
  });

  it('skips BEADS check when showBeads=false', async () => {
    mkdirSync(join(tempDir, 'has-beads', '.beads'), { recursive: true });

    const { status, body } = await get(
      app,
      `/api/filesystem/browse?path=${encodeURIComponent(tempDir)}&showBeads=false`
    );
    expect(status).toBe(200);

    const entries = body.entries as Array<{ name: string; hasBeads: boolean }>;
    const entry = entries.find((e) => e.name === 'has-beads');
    expect(entry?.hasBeads).toBe(false); // showBeads=false means no .beads check
  });
});
