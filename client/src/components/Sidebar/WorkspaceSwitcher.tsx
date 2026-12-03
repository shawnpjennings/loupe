import { useState, useEffect, useCallback, useRef } from 'react';
import {
  listWorkspaces,
  switchWorkspace,
  scanWorkspace,
  autoDiscoverWorkspaces,
  bulkScanWorkspaces,
  updateWorkspace,
  removeWorkspace,
  fetchWorkspaceMetadata,
} from '../../lib/api';
import type { WorkspaceEntry, WorkspaceMetadataMap } from '../../lib/api';
import { SetupWizard } from './SetupWizard';
import { FolderBrowser } from '../shared/FolderBrowser';
import { IconChevronDown } from '../../icons/lucide';

/**
 * Convert an ISO timestamp to a short relative time string.
 * Examples: "just now", "3m ago", "2h ago", "5d ago"
 */
export function formatRelativeTime(isoString: string): string {
  const now = Date.now();
  const then = new Date(isoString).getTime();
  if (isNaN(then)) return '';
  const diffMs = now - then;
  if (diffMs < 0) return 'just now';
  const seconds = Math.floor(diffMs / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/** Retry intervals in ms: 1s, 2s, 4s, then stop retrying */
const RETRY_DELAYS = [1000, 2000, 4000];
/** How often to refresh the workspace list (ms) */
const POLL_INTERVAL = 15_000;

interface WorkspaceSwitcherProps {
  /** Fired on every (re)load of the active workspace — including the first. */
  onWorkspaceChange?: (name: string, path: string) => void;
  /** Live-updates status — shown as a dot beside the workspace name. (lo-75f7) */
  isLive?: boolean;
}

export function WorkspaceSwitcher({ onWorkspaceChange, isLive }: WorkspaceSwitcherProps) {
  const [workspaces, setWorkspaces] = useState<WorkspaceEntry[]>([]);
  const [metadata, setMetadata] = useState<WorkspaceMetadataMap>({});
  const [error, setError] = useState<string | null>(null);
  const [showScan, setShowScan] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [serverDown, setServerDown] = useState(false);
  // Header dropdown (lo-2yj6): actions, workspace list, and the scan/browse/setup forms.
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const retryCount = useRef(0);
  const didAutoDiscover = useRef(false);

  const fetchMetadata = useCallback(async () => {
    try {
      const data = await fetchWorkspaceMetadata();
      setMetadata(data.metadata);
    } catch {
      // Metadata is best-effort — don't block UI
    }
  }, []);

  const fetchWorkspaces = useCallback(async () => {
    try {
      const data = await listWorkspaces();
      setWorkspaces(data.workspaces);
      setServerDown(false);
      retryCount.current = 0;
      // Fire metadata fetch lazily (don't await)
      fetchMetadata();
    } catch {
      setServerDown(true);
    }
  }, [fetchMetadata]);

  // Initial fetch with retry on failure
  useEffect(() => {
    let cancelled = false;

    const attempt = async (index: number) => {
      if (cancelled) return;
      try {
        const data = await listWorkspaces();
        if (cancelled) return;
        setWorkspaces(data.workspaces);
        setServerDown(false);
        retryCount.current = 0;

        // Auto-discover BEADS workspaces on first successful load
        // if the workspace list is small (< 3)
        if (!didAutoDiscover.current && data.workspaces.length < 3) {
          didAutoDiscover.current = true;
          try {
            const discovered = await autoDiscoverWorkspaces();
            if (!cancelled && discovered.discovered.length > 0) {
              // Refresh to show newly discovered workspaces
              const refreshed = await listWorkspaces();
              if (!cancelled) {
                setWorkspaces(refreshed.workspaces);
              }
            }
          } catch {
            // Auto-discover is best-effort
          }
        }
      } catch {
        if (cancelled) return;
        setServerDown(true);
        const delay = RETRY_DELAYS[index];
        if (delay !== undefined) {
          setTimeout(() => attempt(index + 1), delay);
        }
      }
    };

    attempt(0);
    return () => {
      cancelled = true;
    };
  }, []);

  // Poll every 15s to keep the list fresh
  useEffect(() => {
    const id = setInterval(fetchWorkspaces, POLL_INTERVAL);
    return () => clearInterval(id);
  }, [fetchWorkspaces]);

  // Refresh on window focus (e.g. returning after server restart)
  useEffect(() => {
    const onFocus = () => {
      fetchWorkspaces();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [fetchWorkspaces]);

  const handleSwitch = useCallback(
    async (path: string) => {
      try {
        setError(null);
        await switchWorkspace(path);
        await fetchWorkspaces();
        setMenuOpen(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Switch failed');
      }
    },
    [fetchWorkspaces],
  );

  const handleBrowseSelect = useCallback(
    async (path: string) => {
      setError(null);
      try {
        await scanWorkspace(path);
        setShowScan(false);
        await fetchWorkspaces();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Scan failed');
      }
    },
    [fetchWorkspaces],
  );

  const handleSetupComplete = useCallback(() => {
    setShowSetup(false);
    fetchWorkspaces();
  }, [fetchWorkspaces]);

  const [showBulkScan, setShowBulkScan] = useState(false);
  const [bulkScanPath, setBulkScanPath] = useState('~/projects');
  const [bulkScanResult, setBulkScanResult] = useState<string | null>(null);
  const [bulkScanning, setBulkScanning] = useState(false);

  const handleBulkScan = useCallback(async () => {
    if (!bulkScanPath.trim()) return;
    setBulkScanning(true);
    setBulkScanResult(null);
    setError(null);
    try {
      const result = await bulkScanWorkspaces(bulkScanPath.trim());
      if (result.total > 0) {
        setBulkScanResult(
          `Found ${result.total} new workspace${result.total === 1 ? '' : 's'}: ${result.discovered.join(', ')}`,
        );
      } else {
        setBulkScanResult('No new workspaces found');
      }
      await fetchWorkspaces();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk scan failed');
    } finally {
      setBulkScanning(false);
    }
  }, [bulkScanPath, fetchWorkspaces]);

  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const activeWorkspace = workspaces.find((w) => w.active);

  // Notify parent when active workspace changes
  useEffect(() => {
    if (activeWorkspace) {
      onWorkspaceChange?.(activeWorkspace.name, activeWorkspace.path);
    }
  }, [activeWorkspace?.name, activeWorkspace?.path, onWorkspaceChange]);

  // Close the header menu on Escape or a click outside it (same as GlobalSettings).
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    const onPointer = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPointer);
    };
  }, [menuOpen]);

  const handleRenameStart = useCallback((ws: WorkspaceEntry) => {
    setRenamingPath(ws.path);
    setRenameValue(ws.name);
    setConfirmDeletePath(null);
    setTimeout(() => renameInputRef.current?.focus(), 0);
  }, []);

  const handleRenameSubmit = useCallback(async () => {
    if (!renamingPath || !renameValue.trim()) {
      setRenamingPath(null);
      return;
    }
    try {
      setError(null);
      await updateWorkspace(renamingPath, renameValue.trim());
      setRenamingPath(null);
      await fetchWorkspaces();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rename failed');
    }
  }, [renamingPath, renameValue, fetchWorkspaces]);

  const handleDelete = useCallback(
    async (path: string) => {
      try {
        setError(null);
        await removeWorkspace(path);
        setConfirmDeletePath(null);
        await fetchWorkspaces();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Remove failed');
      }
    },
    [fetchWorkspaces],
  );

  const trigger = (
    <span className="flex items-center gap-2 min-w-0">
      {activeWorkspace ? (
        <>
          <span
            className="text-[13px] font-mono font-medium text-loupe-accent uppercase tracking-wider truncate max-w-[14rem]"
            data-testid="workspace-name"
          >
            {activeWorkspace.name}
          </span>
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${isLive ? 'bg-status-progress' : 'bg-loupe-accent'}`}
            title={isLive ? 'Live updates active' : 'Polling every 15s'}
            data-testid="live-indicator"
          />
        </>
      ) : (
        <span
          className={`text-xs font-body ${serverDown ? 'text-priority-critical/80' : 'text-loupe-muted'}`}
          data-testid="no-active-workspace"
        >
          {serverDown ? 'Server unreachable' : 'No active workspace'}
        </span>
      )}
      <span data-testid="workspace-dropdown-toggle" className="shrink-0">
        <IconChevronDown
          size={14}
          className={`text-loupe-accent transition-transform ${menuOpen ? 'rotate-180' : ''}`}
        />
      </span>
    </span>
  );

  // Lives in the app header (lo-2yj6) so every view can switch workspace — the
  // List panel no longer carries it. Always mounted: it reports the active
  // workspace to the app on load (tab title, live indicator).
  return (
    <div
      // basis-0 + min-w: the header line-breaks as if this were 5rem wide, then it
      // grows into the free space (up to its own width) and truncates the name, so
      // it never pushes New Bead onto a second row at 1280px.
      className="relative flex items-center gap-2 basis-0 grow min-w-[5rem] max-w-max"
      ref={rootRef}
      data-testid="workspace-switcher"
    >
      <span className="text-[10px] font-body font-medium text-loupe-muted uppercase tracking-widest shrink-0 hidden 2xl:inline">
        Workspace
      </span>
      <button
        type="button"
        className="flex items-center gap-2 min-w-0 px-2 py-1 rounded-lg border border-shell-border-soft hover:border-loupe-accent transition-colors"
        onClick={() => setMenuOpen((p) => !p)}
        title={
          activeWorkspace ? `${activeWorkspace.path} — switch workspace` : 'Choose a workspace'
        }
        aria-expanded={menuOpen}
        data-testid={activeWorkspace ? 'active-workspace' : 'workspace-menu-toggle'}
      >
        {trigger}
      </button>

      {menuOpen && (
        <div
          className="absolute left-0 top-full mt-2 z-[300] w-[22rem] max-w-[calc(100vw-2rem)] max-h-[70vh] overflow-y-auto rounded-lg border border-shell-border-soft bg-shell-bg shadow-lg p-3"
          data-testid="workspace-menu"
          role="dialog"
          aria-label="Workspaces"
        >
          <div className="flex items-center gap-2 mb-2">
            <h2 className="text-[10px] font-body font-medium text-loupe-muted uppercase tracking-widest">
              Workspace
            </h2>
            <div className="ml-auto" />
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  setShowSetup((p) => !p);
                  setShowScan(false);
                  setShowBulkScan(false);
                }}
                className="text-[10px] font-mono text-loupe-accent hover:text-loupe-text transition-colors uppercase tracking-wider"
                title="Set up a new BEADS workspace"
                data-testid="setup-toggle"
              >
                Setup
              </button>
              <span className="text-[10px] text-loupe-muted/30">|</span>
              <button
                onClick={() => {
                  setShowBulkScan((p) => !p);
                  setShowScan(false);
                  setShowSetup(false);
                  setBulkScanResult(null);
                }}
                className="text-[10px] font-mono text-loupe-muted hover:text-loupe-accent transition-colors uppercase tracking-wider"
                title="Scan a directory for workspaces"
                data-testid="bulk-scan-toggle"
              >
                Scan
              </button>
              <span className="text-[10px] text-loupe-muted/30">|</span>
              <button
                onClick={() => {
                  setShowScan((p) => !p);
                  setShowSetup(false);
                  setShowBulkScan(false);
                }}
                className="text-[10px] font-mono text-loupe-muted hover:text-loupe-accent transition-colors uppercase tracking-wider"
                title="Browse for existing workspace"
                data-testid="scan-toggle"
              >
                Browse
              </button>
            </div>
          </div>
          <p
            className="text-[10px] font-body text-loupe-muted mb-2"
            data-testid="workspace-switch-note"
          >
            Switching changes the workspace in every open Loupe tab.
          </p>

          {/* Workspace list */}
          {workspaces.length > 1 && (
            <div className="flex flex-col gap-1 mb-2" data-testid="workspace-list">
              {workspaces.map((w) => (
                <div
                  key={w.path}
                  className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-mono group ${
                    w.active
                      ? 'bg-loupe-accent/10 text-loupe-accent'
                      : 'text-loupe-muted hover:bg-loupe-border/30'
                  }`}
                  data-testid="workspace-row"
                >
                  {renamingPath === w.path ? (
                    <input
                      ref={renameInputRef}
                      className="flex-1 bg-loupe-bg border border-loupe-accent rounded px-1 py-0.5 text-xs font-mono text-loupe-text outline-none"
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleRenameSubmit();
                        if (e.key === 'Escape') setRenamingPath(null);
                      }}
                      onBlur={handleRenameSubmit}
                      data-testid="workspace-rename-input"
                    />
                  ) : confirmDeletePath === w.path ? (
                    <span className="flex-1 flex items-center gap-1">
                      <span className="text-[10px] text-priority-critical">
                        Remove from registry?
                      </span>
                      <button
                        onClick={() => handleDelete(w.path)}
                        className="text-[10px] text-priority-critical hover:text-priority-critical font-medium uppercase tracking-wider"
                        data-testid="workspace-confirm-remove"
                      >
                        Remove
                      </button>
                      <button
                        onClick={() => setConfirmDeletePath(null)}
                        className="text-[10px] text-loupe-muted hover:text-loupe-text uppercase tracking-wider"
                        data-testid="workspace-cancel-remove"
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <>
                      {w.valid === false && (
                        <span
                          className="text-priority-high text-[10px] flex-shrink-0"
                          title="BEADS not initialized — click Setup to configure this workspace"
                          data-testid="workspace-invalid-warning"
                        >
                          ⚠
                        </span>
                      )}
                      <button
                        className={`flex-1 text-left truncate ${w.valid === false ? 'opacity-50 cursor-not-allowed' : ''}`}
                        onClick={() => !w.active && w.valid !== false && handleSwitch(w.path)}
                        title={w.valid === false ? `Invalid workspace: ${w.path}` : w.path}
                        data-testid="workspace-name"
                        disabled={w.valid === false}
                      >
                        {w.name}
                      </button>
                      {/* Metadata: open count + last active */}
                      {w.valid !== false && metadata[w.path] && (
                        <span
                          className="flex-shrink-0 text-[10px] text-loupe-muted whitespace-nowrap"
                          data-testid="workspace-metadata"
                        >
                          {metadata[w.path].openCount > 0 && (
                            <span data-testid="workspace-open-count">
                              {metadata[w.path].openCount} open
                            </span>
                          )}
                          {metadata[w.path].openCount > 0 && metadata[w.path].lastActive && (
                            <span className="mx-0.5">&middot;</span>
                          )}
                          {metadata[w.path].lastActive && (
                            <span data-testid="workspace-last-active">
                              {formatRelativeTime(metadata[w.path].lastActive!)}
                            </span>
                          )}
                        </span>
                      )}
                      <button
                        onClick={() => handleRenameStart(w)}
                        className="opacity-0 group-hover:opacity-100 text-loupe-muted hover:text-loupe-accent transition-opacity"
                        title="Rename"
                        data-testid="workspace-rename-btn"
                      >
                        ✎
                      </button>
                      <button
                        onClick={() => {
                          setConfirmDeletePath(w.path);
                          setRenamingPath(null);
                        }}
                        className="opacity-0 group-hover:opacity-100 text-loupe-muted hover:text-priority-critical transition-opacity"
                        title="Remove from registry"
                        data-testid="workspace-delete-btn"
                      >
                        ✕
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Bulk scan panel */}
          {showBulkScan && (
            <div className="mt-2 flex flex-col gap-2" data-testid="bulk-scan-panel">
              <label className="text-[10px] font-mono text-loupe-muted">
                Root directory to scan:
              </label>
              <div className="flex gap-1">
                <input
                  className="flex-1 bg-loupe-bg border border-loupe-border rounded px-2 py-1 text-xs font-mono text-loupe-text outline-none focus:border-loupe-accent"
                  value={bulkScanPath}
                  onChange={(e) => setBulkScanPath(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleBulkScan();
                  }}
                  placeholder="~/projects"
                  data-testid="bulk-scan-input"
                />
                <button
                  onClick={handleBulkScan}
                  disabled={bulkScanning}
                  className="px-2 py-1 text-[10px] font-mono bg-loupe-accent/20 text-loupe-accent rounded hover:bg-loupe-accent/30 transition-colors disabled:opacity-50 uppercase tracking-wider"
                  data-testid="bulk-scan-submit"
                >
                  {bulkScanning ? 'Scanning...' : 'Scan'}
                </button>
              </div>
              {bulkScanResult && (
                <p
                  className="text-[10px] font-mono text-loupe-accent"
                  data-testid="bulk-scan-result"
                >
                  {bulkScanResult}
                </p>
              )}
            </div>
          )}

          {/* Folder browser */}
          {showScan && (
            <div className="mt-2" data-testid="scan-browser-container">
              <FolderBrowser
                onSelect={handleBrowseSelect}
                onCancel={() => setShowScan(false)}
                label="Browse for workspace"
              />
            </div>
          )}

          {error && (
            <p
              className="text-[10px] text-priority-critical font-body mt-1"
              data-testid="workspace-error"
            >
              {error}
            </p>
          )}

          {/* Setup Wizard — inside switcher so bead-list panel scroll includes it */}
          {showSetup && (
            <SetupWizard onComplete={handleSetupComplete} onCancel={() => setShowSetup(false)} />
          )}
        </div>
      )}
    </div>
  );
}
