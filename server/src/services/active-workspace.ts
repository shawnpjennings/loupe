import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { detectWorkspace } from './workspace.js';
import { loupeHomeDir } from './loupe-home.js';
import type { WorkspaceInfo } from '../types.js';

/** ~/.loupe/active-workspace.json, or under LOUPE_HOME (lo-zy1r). */
const activeWorkspaceFile = (): string => join(loupeHomeDir(), 'active-workspace.json');

/**
 * Mutable active workspace. Defaults to detecting from cwd on first access.
 */
let activeWorkspace: WorkspaceInfo | null | undefined;

/**
 * Load persisted active workspace path from ~/.loupe/active-workspace.json.
 * Returns the path string or null if the file doesn't exist or is invalid.
 */
export function loadPersistedWorkspace(): string | null {
  const file = activeWorkspaceFile();
  if (!existsSync(file)) return null;
  try {
    const raw = readFileSync(file, 'utf-8');
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null && 'path' in parsed) {
      const p = (parsed as Record<string, unknown>).path;
      if (typeof p === 'string' && p.length > 0) return p;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Persist active workspace path to ~/.loupe/active-workspace.json.
 */
export function persistActiveWorkspace(path: string): void {
  const dir = loupeHomeDir();
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(activeWorkspaceFile(), JSON.stringify({ path }, null, 2) + '\n', 'utf-8');
}

export function getActiveWorkspace(): WorkspaceInfo | null {
  if (activeWorkspace === undefined) {
    // Try loading from persisted file first
    const persistedPath = loadPersistedWorkspace();
    if (persistedPath) {
      const ws = detectWorkspace(persistedPath);
      if (ws) {
        activeWorkspace = ws;
        return activeWorkspace;
      }
    }
    // Fall back to cwd detection
    activeWorkspace = detectWorkspace(process.cwd());
  }
  return activeWorkspace;
}

export function setActiveWorkspace(workspace: WorkspaceInfo | null): void {
  activeWorkspace = workspace;
  if (workspace) {
    persistActiveWorkspace(workspace.root);
  }
}

export function resetActiveWorkspace(): void {
  activeWorkspace = undefined;
}
