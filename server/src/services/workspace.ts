import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname, resolve, basename } from 'node:path';
import { homedir } from 'node:os';
import type { LoupeConfig, WorkspaceInfo } from '../types.js';
import { loupeHomeDir } from './loupe-home.js';
import { DEFAULT_CONFIG } from '../types.js';

const CONFIG_FILENAME = '.loupe.json';
/** Global registry files live in ~/.loupe, or under LOUPE_HOME (lo-zy1r). */
const globalWorkspacesFile = (): string => join(loupeHomeDir(), 'workspaces.json');

/**
 * Check whether a directory is a valid BEADS workspace.
 * Requires:
 *  - `.beads/` directory exists
 *  - Either `.beads/metadata.json` exists (Dolt or SQLite backend)
 *    OR `.beads/beads.db` exists (legacy SQLite workspace without metadata)
 */
export function isValidBeadsWorkspace(dirPath: string): boolean {
  const beadsDir = join(dirPath, '.beads');
  if (!existsSync(beadsDir)) return false;

  try {
    const stat = statSync(beadsDir);
    if (!stat.isDirectory()) return false;
  } catch {
    return false;
  }

  // Check for metadata.json (modern workspaces)
  const metadataPath = join(beadsDir, 'metadata.json');
  if (existsSync(metadataPath)) {
    try {
      const raw = readFileSync(metadataPath, 'utf-8');
      const parsed: unknown = JSON.parse(raw);
      // A JSON array is also typeof 'object' — exclude it; a real
      // metadata.json is always a plain object.
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        return true;
      }
    } catch {
      // Invalid JSON — fall through to other checks
    }
  }

  // Check for beads.db (legacy SQLite workspaces without metadata.json)
  if (existsSync(join(beadsDir, 'beads.db'))) return true;

  // Check for dolt/ directory (Dolt workspaces that may lack metadata.json)
  if (existsSync(join(beadsDir, 'dolt', '.dolt'))) return true;

  return false;
}

/**
 * Walk up from `startDir` looking for a `.beads/` directory.
 * Returns the workspace info or null if not found.
 */
export function detectWorkspace(startDir: string): WorkspaceInfo | null {
  // Normalize Windows backslashes and expand ~ to home directory
  let normalized = startDir.replace(/\\/g, '/');
  if (normalized.startsWith('~/') || normalized === '~') {
    normalized = join(homedir(), normalized.slice(1));
  } else if (!normalized.startsWith('/')) {
    // Relative path — resolve against home directory (most likely intent)
    normalized = join(homedir(), normalized);
  }
  let current = resolve(normalized);

  for (;;) {
    const beadsDir = join(current, '.beads');
    if (existsSync(beadsDir)) {
      const config = loadConfig(current);
      return { root: current, beadsDir, config };
    }

    const parent = dirname(current);
    if (parent === current) {
      // Reached filesystem root
      return null;
    }
    current = parent;
  }
}

/**
 * Load workspace-specific config from `.loupe.json`, falling back to defaults.
 */
export function loadConfig(workspaceRoot: string): LoupeConfig {
  const configPath = join(workspaceRoot, CONFIG_FILENAME);
  if (!existsSync(configPath)) {
    return { ...DEFAULT_CONFIG };
  }

  try {
    const raw = readFileSync(configPath, 'utf-8');
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return { ...DEFAULT_CONFIG };
    }
    const obj = parsed as Record<string, unknown>;
    return {
      screenshotDir:
        typeof obj.screenshotDir === 'string' ? obj.screenshotDir : DEFAULT_CONFIG.screenshotDir,
      defaultTemplate:
        typeof obj.defaultTemplate === 'string'
          ? obj.defaultTemplate
          : DEFAULT_CONFIG.defaultTemplate,
      defaultPriority:
        typeof obj.defaultPriority === 'number'
          ? obj.defaultPriority
          : DEFAULT_CONFIG.defaultPriority,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

/**
 * Save workspace config to `.loupe.json`.
 */
export function saveConfig(workspaceRoot: string, config: LoupeConfig): void {
  const configPath = join(workspaceRoot, CONFIG_FILENAME);
  writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n', 'utf-8');
}

/**
 * Load the global workspaces registry (~/.loupe/workspaces.json).
 */
export function loadGlobalWorkspaces(): string[] {
  if (!existsSync(globalWorkspacesFile())) {
    return [];
  }
  try {
    const raw = readFileSync(globalWorkspacesFile(), 'utf-8');
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

/**
 * Register a workspace in the global registry.
 */
export function registerWorkspace(workspaceRoot: string): void {
  const workspaces = loadGlobalWorkspaces();
  const resolved = resolve(workspaceRoot);
  if (!workspaces.includes(resolved)) {
    workspaces.push(resolved);
    if (!existsSync(loupeHomeDir())) {
      mkdirSync(loupeHomeDir(), { recursive: true });
    }
    writeFileSync(globalWorkspacesFile(), JSON.stringify(workspaces, null, 2) + '\n', 'utf-8');
  }
}

/**
 * Remove a workspace from the global registry. Does NOT delete files on disk.
 */
export function unregisterWorkspace(workspacePath: string): boolean {
  const workspaces = loadGlobalWorkspaces();
  const resolved = resolve(workspacePath);
  const idx = workspaces.indexOf(resolved);
  if (idx === -1) return false;
  workspaces.splice(idx, 1);
  writeFileSync(globalWorkspacesFile(), JSON.stringify(workspaces, null, 2) + '\n', 'utf-8');
  // Also remove any display name metadata
  removeWorkspaceDisplayName(resolved);
  return true;
}

// --- Display name metadata (stored separately from the path registry) ---

const workspaceMetadataFile = (): string => join(loupeHomeDir(), 'workspace-metadata.json');

interface WorkspaceMetadata {
  [path: string]: { displayName?: string };
}

function loadMetadata(): WorkspaceMetadata {
  if (!existsSync(workspaceMetadataFile())) return {};
  try {
    const raw = readFileSync(workspaceMetadataFile(), 'utf-8');
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};
    return parsed as WorkspaceMetadata;
  } catch {
    return {};
  }
}

function saveMetadata(meta: WorkspaceMetadata): void {
  if (!existsSync(loupeHomeDir())) {
    mkdirSync(loupeHomeDir(), { recursive: true });
  }
  writeFileSync(workspaceMetadataFile(), JSON.stringify(meta, null, 2) + '\n', 'utf-8');
}

/**
 * Get the display name for a workspace (falls back to basename of path).
 */
export function getWorkspaceDisplayName(workspacePath: string): string {
  const resolved = resolve(workspacePath);
  const meta = loadMetadata();
  return meta[resolved]?.displayName || basename(resolved);
}

/**
 * Set a custom display name for a workspace.
 */
export function setWorkspaceDisplayName(workspacePath: string, displayName: string): void {
  const resolved = resolve(workspacePath);
  const meta = loadMetadata();
  meta[resolved] = { ...meta[resolved], displayName };
  saveMetadata(meta);
}

/**
 * Remove display name metadata for a workspace.
 */
function removeWorkspaceDisplayName(workspacePath: string): void {
  const meta = loadMetadata();
  delete meta[workspacePath];
  saveMetadata(meta);
}
