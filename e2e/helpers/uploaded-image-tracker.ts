import { existsSync, readdirSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve, sep } from 'node:path';
import type { Page, Response } from '@playwright/test';

/**
 * Track the exact screenshot files a spec's uploads create, and remove only
 * those (lo-odsa). An upload POSTs /api/images; the server picks a fresh,
 * de-duplicated name (test-screenshot.png → test-screenshot-1.png when the
 * first exists) and returns its workspace-relative `path`. Recording that
 * response is the only reliable way to know which file this run created —
 * no name guessing, no glob.
 *
 * Two independent guards keep cleanup from touching anything else:
 *  - a file that already existed when the tracker was created is never removed
 *  - a git-tracked file is never removed
 */
export class UploadedImageTracker {
  readonly created: string[] = [];
  private readonly preexisting: Set<string>;
  private readonly pending: Array<Promise<string | null>> = [];

  constructor(
    private readonly workspaceRoot: string,
    private readonly screenshotDir = 'docs/ticket_images',
  ) {
    this.preexisting = new Set(this.listDir());
  }

  /** Names in the screenshot dir right now. */
  listDir(): string[] {
    const dir = join(this.workspaceRoot, this.screenshotDir);
    return existsSync(dir) ? readdirSync(dir).sort() : [];
  }

  /** Record every successful POST /api/images this page makes. */
  attach(page: Page): void {
    page.on('response', (res: Response) => {
      this.pending.push(this.recordResponse(res));
    });
  }

  /** Record the saved path from a POST /api/images response (no-op for anything else). */
  async recordResponse(res: Response): Promise<string | null> {
    if (res.request().method() !== 'POST') return null;
    if (!new URL(res.url()).pathname.endsWith('/api/images')) return null;
    if (!res.ok()) return null;
    try {
      const body = (await res.json()) as { path?: unknown };
      if (typeof body.path === 'string' && body.path) {
        if (!this.created.includes(body.path)) this.created.push(body.path);
        return body.path;
      }
    } catch {
      /* response body unavailable (page closed) */
    }
    return null;
  }

  /** Register a workspace-relative path by hand (used by the guard tests). */
  record(relativePath: string): void {
    if (!this.created.includes(relativePath)) this.created.push(relativePath);
  }

  private isGitTracked(relativePath: string): boolean {
    try {
      execFileSync('git', ['ls-files', '--error-unmatch', '--', relativePath], {
        cwd: this.workspaceRoot,
        stdio: 'ignore',
      });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Remove exactly the recorded files. Returns what was removed and what was
   * skipped (with the reason), so specs can assert on it. Awaits responses
   * still being read, so a test that failed mid-upload is still cleaned up.
   */
  async cleanup(): Promise<{
    removed: string[];
    skipped: Array<{ path: string; reason: string }>;
  }> {
    await Promise.allSettled(this.pending.splice(0));
    const removed: string[] = [];
    const skipped: Array<{ path: string; reason: string }> = [];
    const dir = resolve(this.workspaceRoot, this.screenshotDir);
    for (const rel of this.created.splice(0)) {
      const abs = resolve(this.workspaceRoot, rel);
      const name = abs.slice(dir.length + 1);
      if (!abs.startsWith(dir + sep) || name.includes(sep)) {
        skipped.push({ path: rel, reason: 'outside screenshot dir' });
      } else if (this.preexisting.has(name)) {
        skipped.push({ path: rel, reason: 'existed before this run' });
      } else if (this.isGitTracked(rel)) {
        skipped.push({ path: rel, reason: 'git-tracked' });
      } else if (!existsSync(abs)) {
        skipped.push({ path: rel, reason: 'already gone' });
      } else {
        unlinkSync(abs);
        removed.push(rel);
      }
    }
    return { removed, skipped };
  }
}
