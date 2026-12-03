import { useState, useEffect, useCallback, useRef } from 'react';
import { browseFolders } from '../../lib/api';
import type { DirectoryEntry, BrowseResult } from '../../lib/api';

interface FolderBrowserProps {
  onSelect: (path: string) => void;
  onCancel: () => void;
  initialPath?: string;
  label?: string;
}

/**
 * Compact folder browser for the sidebar. Lists directories at a given path,
 * annotates BEADS workspaces with an amber dot, and lets the user navigate
 * and select a folder.
 */
export function FolderBrowser({
  onSelect,
  onCancel,
  initialPath,
  label = 'Browse Folders',
}: FolderBrowserProps) {
  const [browseResult, setBrowseResult] = useState<BrowseResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [pathInput, setPathInput] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  const loadDirectory = useCallback(async (path?: string) => {
    setLoading(true);
    setError(null);
    setSelected(null);
    try {
      const result = await browseFolders(path);
      setBrowseResult(result);
      setPathInput(result.path);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to browse');
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load
  useEffect(() => {
    loadDirectory(initialPath);
  }, [initialPath, loadDirectory]);

  const handleNavigate = useCallback(
    (path: string) => {
      loadDirectory(path);
    },
    [loadDirectory],
  );

  const handleSelect = useCallback(
    (entry: DirectoryEntry) => {
      if (selected === entry.path) {
        // Double-click behavior: select immediately
        onSelect(entry.path);
      } else {
        setSelected(entry.path);
      }
    },
    [selected, onSelect],
  );

  const handleDoubleClick = useCallback(
    (entry: DirectoryEntry) => {
      onSelect(entry.path);
    },
    [onSelect],
  );

  const handlePathSubmit = useCallback(() => {
    const trimmed = pathInput.trim();
    if (trimmed) {
      loadDirectory(trimmed);
    }
  }, [pathInput, loadDirectory]);

  const handleSelectCurrent = useCallback(() => {
    if (selected) {
      onSelect(selected);
    }
  }, [selected, onSelect]);

  // Breadcrumb segments from current path
  const breadcrumbs = browseResult ? buildBreadcrumbs(browseResult.path) : [];

  const selectedName = selected ? selected.split('/').filter(Boolean).pop() || selected : null;

  return (
    <div className="border border-loupe-border rounded bg-loupe-bg/90" data-testid="folder-browser">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-loupe-border">
        <span className="text-[10px] font-body font-medium text-loupe-muted uppercase tracking-wider">
          {label}
        </span>
        <button
          onClick={onCancel}
          className="text-[10px] font-mono text-loupe-muted hover:text-loupe-text transition-colors uppercase tracking-wider"
          data-testid="folder-browser-cancel"
        >
          Cancel
        </button>
      </div>

      {/* Breadcrumb path */}
      <div
        className="px-3 py-1.5 text-[10px] font-mono text-loupe-muted border-b border-loupe-border overflow-x-auto whitespace-nowrap scrollbar-hide"
        data-testid="folder-browser-breadcrumb"
      >
        {breadcrumbs.map((crumb, i) => (
          <span key={crumb.path}>
            {i > 0 && <span className="text-loupe-border mx-0.5">/</span>}
            <button
              onClick={() => handleNavigate(crumb.path)}
              className="hover:text-loupe-accent transition-colors"
              data-testid={`breadcrumb-${i}`}
            >
              {crumb.name}
            </button>
          </span>
        ))}
      </div>

      {/* Direct path input */}
      <div className="flex gap-1 px-3 py-1.5 border-b border-loupe-border">
        <input
          type="text"
          value={pathInput}
          onChange={(e) => setPathInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handlePathSubmit()}
          placeholder="/path/to/directory"
          className="flex-1 px-2 py-1 text-[11px] font-mono bg-loupe-surface border border-loupe-border rounded text-loupe-text placeholder:text-loupe-muted/40 outline-none focus:border-loupe-accent"
          data-testid="folder-browser-path-input"
        />
        <button
          onClick={handlePathSubmit}
          className="px-2 py-1 text-[10px] font-mono text-loupe-muted border border-loupe-border rounded hover:text-loupe-accent hover:border-loupe-accent transition-colors uppercase tracking-wider"
          data-testid="folder-browser-go"
          title="Navigate to path"
        >
          Go
        </button>
      </div>

      {/* Directory listing */}
      <div
        ref={listRef}
        className="max-h-[200px] overflow-y-auto"
        data-testid="folder-browser-list"
      >
        {loading && (
          <div className="px-3 py-4 text-center">
            <span className="text-xs text-loupe-muted font-body animate-pulse">Loading...</span>
          </div>
        )}

        {error && (
          <div className="px-3 py-3 text-center" data-testid="folder-browser-error">
            <p className="text-[11px] text-priority-critical font-body">{error}</p>
            <button
              onClick={() => loadDirectory()}
              className="mt-1 text-[10px] font-mono text-loupe-muted hover:text-loupe-accent transition-colors"
            >
              Reset to default
            </button>
          </div>
        )}

        {!loading && !error && browseResult && (
          <>
            {/* Parent directory nav */}
            {browseResult.parent && (
              <button
                onClick={() => handleNavigate(browseResult.parent!)}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-left hover:bg-loupe-surface/60 transition-colors group"
                data-testid="folder-browser-parent"
              >
                <span className="text-xs text-loupe-muted group-hover:text-loupe-accent">
                  {'\u{1F4C1}'}
                </span>
                <span className="text-[11px] font-mono text-loupe-muted group-hover:text-loupe-accent">
                  ..
                </span>
              </button>
            )}

            {/* Directory entries */}
            {browseResult.entries.length === 0 && !browseResult.parent && (
              <div className="px-3 py-4 text-center">
                <span className="text-[11px] text-loupe-muted font-body">Empty directory</span>
              </div>
            )}

            {browseResult.entries.map((entry) => (
              <button
                key={entry.path}
                onClick={() => handleSelect(entry)}
                onDoubleClick={() => handleDoubleClick(entry)}
                className={`w-full flex items-center gap-2 px-3 py-1.5 text-left transition-colors group ${
                  selected === entry.path
                    ? 'bg-loupe-accent/10 border-l-2 border-loupe-accent'
                    : 'hover:bg-loupe-surface/60 border-l-2 border-transparent'
                }`}
                data-testid={`folder-entry-${entry.name}`}
              >
                <span className="text-xs text-loupe-muted group-hover:text-loupe-text shrink-0">
                  {'\u{1F4C1}'}
                </span>
                <span
                  className={`flex-1 text-[11px] font-mono truncate ${
                    selected === entry.path ? 'text-loupe-accent' : 'text-loupe-text'
                  }`}
                >
                  {entry.name}
                </span>
                {entry.hasBeads && (
                  <span
                    className="shrink-0 w-1.5 h-1.5 rounded-full bg-loupe-accent"
                    title="BEADS workspace"
                    data-testid={`beads-badge-${entry.name}`}
                  />
                )}
                {selected === entry.path && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleNavigate(entry.path);
                    }}
                    className="shrink-0 text-[10px] font-mono text-loupe-muted hover:text-loupe-accent"
                    title="Navigate into"
                    data-testid={`folder-navigate-${entry.name}`}
                  >
                    {'\u25B6'}
                  </button>
                )}
              </button>
            ))}
          </>
        )}
      </div>

      {/* Action bar */}
      <div className="px-3 py-2 border-t border-loupe-border">
        <button
          onClick={handleSelectCurrent}
          disabled={!selected}
          className="w-full px-3 py-1.5 text-xs font-body bg-loupe-accent text-loupe-bg rounded hover:opacity-90 disabled:opacity-30 transition-opacity uppercase tracking-wider"
          data-testid="folder-browser-select"
        >
          {selectedName ? `Select "${selectedName}"` : 'Select a folder'}
        </button>
      </div>
    </div>
  );
}

/**
 * Build clickable breadcrumb segments from a path.
 * e.g. "~/projects" → [
 *   { name: "/", path: "/" },
 *   { name: "home", path: "/home" },
 *   { name: "user", path: "~" },
 *   { name: "projects", path: "~/projects" }
 * ]
 */
function buildBreadcrumbs(fullPath: string): Array<{ name: string; path: string }> {
  const segments = fullPath.split('/').filter(Boolean);
  const crumbs: Array<{ name: string; path: string }> = [{ name: '/', path: '/' }];
  let accumulated = '';
  for (const seg of segments) {
    accumulated += '/' + seg;
    crumbs.push({ name: seg, path: accumulated });
  }
  return crumbs;
}
