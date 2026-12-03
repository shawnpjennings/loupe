import type { ViewId } from '../lib/viewModel';
import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { listRecentIssues, exportBead } from '../lib/api';
import type { RecentIssue } from '../lib/api';

export interface CommandPaletteActions {
  /** Pick one of the five views (lo-41lp). */
  onSelectView: (view: ViewId) => void;
  onNewBead: () => void;
  onSaveImages: () => void;
  onShowShortcuts: () => void;
  onSelectBead: (id: string, preview?: RecentIssue) => void;
  viewingBeadId: string | null;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  actions: CommandPaletteActions;
}

interface PaletteItem {
  id: string;
  label: string;
  group: string;
  keywords: string;
  disabled?: boolean;
  run: () => void;
}

const AGENTS_MD_URL = 'https://github.com/shawnpjennings/loupe/blob/main/AGENTS.md';

export function CommandPalette({ isOpen, onClose, actions }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentIssues, setRecentIssues] = useState<RecentIssue[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveIndex(0);
    void listRecentIssues(30).then((data) => setRecentIssues(data.issues));
    const t = setTimeout(() => inputRef.current?.focus(), 0);
    return () => clearTimeout(t);
  }, [isOpen]);

  const staticItems = useMemo<PaletteItem[]>(
    () => [
      {
        id: 'go-to-capture',
        label: 'Go to Capture',
        group: 'View',
        keywords: 'capture home paste annotate list detail canvas',
        run: () => {
          actions.onSelectView('capture');
          onClose();
        },
      },
      {
        id: 'focus-mode',
        label: 'Go to Focus',
        group: 'View',
        keywords: 'focus f11 fullscreen canvas',
        run: () => {
          actions.onSelectView('focus');
          onClose();
        },
      },
      {
        id: 'go-to-list',
        label: 'Go to Table',
        group: 'View',
        keywords: 'table list browse lens rows',
        run: () => {
          actions.onSelectView('table');
          onClose();
        },
      },
      {
        id: 'go-to-board',
        label: 'Go to Kanban',
        group: 'View',
        keywords: 'kanban board lens columns',
        run: () => {
          actions.onSelectView('kanban');
          onClose();
        },
      },
      {
        id: 'go-to-mission',
        label: 'Go to Mission',
        group: 'View',
        keywords: 'mission control workspaces all projects lens',
        run: () => {
          actions.onSelectView('mission');
          onClose();
        },
      },
      {
        id: 'new-bead',
        label: 'New Bead',
        group: 'Action',
        keywords: 'create issue form',
        run: () => {
          actions.onNewBead();
          onClose();
        },
      },
      {
        id: 'save-images',
        label: 'Save Images',
        group: 'Action',
        keywords: 'screenshot export ctrl s',
        run: () => {
          actions.onSaveImages();
          onClose();
        },
      },
      {
        id: 'export-bead',
        label: 'Export bead HTML',
        group: 'Action',
        keywords: 'export html bead',
        disabled: !actions.viewingBeadId,
        run: () => {
          const id = actions.viewingBeadId;
          if (!id) return;
          void exportBead(id).then((result) => {
            window.open(result.previewUrl, '_blank', 'noopener,noreferrer');
          });
          onClose();
        },
      },
      {
        id: 'shortcuts',
        label: 'Keyboard shortcuts',
        group: 'Action',
        keywords: 'help ? keys',
        run: () => {
          actions.onShowShortcuts();
          onClose();
        },
      },
      {
        id: 'agents-docs',
        label: 'Open AGENTS.md',
        group: 'Docs',
        keywords: 'agents agent-ready has-screenshot labels',
        run: () => {
          window.open(AGENTS_MD_URL, '_blank', 'noopener,noreferrer');
          onClose();
        },
      },
    ],
    [actions, onClose],
  );

  const beadItems = useMemo<PaletteItem[]>(
    () =>
      recentIssues.map((issue) => ({
        id: `bead-${issue.id}`,
        label: `${issue.id} — ${issue.title}`,
        group: 'Recent',
        keywords: `${issue.id} ${issue.title} ${issue.status} ${issue.type}`,
        run: () => {
          actions.onSelectBead(issue.id, issue);
          onClose();
        },
      })),
    [recentIssues, actions, onClose],
  );

  const allItems = useMemo(() => [...staticItems, ...beadItems], [staticItems, beadItems]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.filter((item) => !item.disabled);
    return allItems.filter(
      (item) =>
        !item.disabled &&
        (item.label.toLowerCase().includes(q) ||
          item.keywords.toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q)),
    );
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const runItem = useCallback((item: PaletteItem) => {
    if (item.disabled) return;
    item.run();
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => Math.max(i - 1, 0));
        return;
      }
      if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        runItem(filtered[activeIndex]);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, filtered, activeIndex, onClose, runItem]);

  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-palette-index="${activeIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-start justify-center pt-[10vh] z-[1000]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="command-palette-overlay"
    >
      <div
        className="float-card w-[min(520px,92vw)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        data-testid="command-palette"
      >
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Jump to view, bead, or action…"
          className="w-full px-4 py-3 text-sm font-body bg-transparent border-b border-shell-border-soft text-shell-fg placeholder:text-shell-faint outline-none"
          data-testid="command-palette-input"
        />
        <div ref={listRef} className="max-h-[min(360px,50vh)] overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <p className="px-4 py-6 text-sm text-shell-muted text-center">No matches</p>
          ) : (
            filtered.map((item, idx) => (
              <div key={item.id}>
                {(idx === 0 || filtered[idx - 1].group !== item.group) && (
                  <p className="px-4 pt-2 pb-1 text-[10px] font-medium uppercase tracking-widest text-shell-faint">
                    {item.group}
                  </p>
                )}
                <button
                  type="button"
                  disabled={item.disabled}
                  onClick={() => runItem(item)}
                  onMouseEnter={() => setActiveIndex(idx)}
                  data-palette-index={idx}
                  data-testid={`command-palette-item-${item.id}`}
                  className={`
                    w-full flex items-center justify-between gap-3 px-4 py-2 text-left text-sm font-body uppercase tracking-wider
                    transition-colors disabled:opacity-40 disabled:cursor-not-allowed
                    ${idx === activeIndex ? 'bg-shell-fg text-shell-inv' : 'text-shell-fg hover:bg-shell-wash'}
                  `}
                >
                  <span className="truncate">{item.label}</span>
                  <span
                    className={`text-[10px] font-mono shrink-0 ${
                      idx === activeIndex ? 'text-shell-inv/70' : 'text-shell-faint'
                    }`}
                  >
                    {item.group}
                  </span>
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
