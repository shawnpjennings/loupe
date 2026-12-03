interface AppFooterProps {
  viewHint?: string;
  /** Opens the shortcuts overlay; the "? shortcuts" hint is its button (lo-xhai). */
  onOpenShortcuts?: () => void;
}

export function AppFooter({ viewHint = 'capture · ⌘K', onOpenShortcuts }: AppFooterProps) {
  return (
    <footer className="shrink-0 px-3 pb-3" data-testid="app-footer">
      <div className="max-w-[1560px] mx-auto flex items-center justify-between gap-4 pt-2 border-t border-shell-border-soft text-[10px] uppercase tracking-[0.14em] text-shell-faint">
        <span>loupe · MIT · local-first</span>
        <span>
          {viewHint} ·{' '}
          <button
            type="button"
            onClick={onOpenShortcuts}
            className="uppercase tracking-[0.14em] hover:text-shell-fg underline-offset-2 hover:underline transition-colors"
            title="Keyboard shortcuts (?)"
            data-testid="footer-shortcuts"
          >
            ? shortcuts
          </button>
        </span>
        <div className="flex items-center gap-3">
          <a
            href="https://github.com/shawnpjennings/loupe#readme"
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono normal-case tracking-normal hover:text-shell-fg transition-colors"
            title="Loupe README on GitHub"
            data-testid="docs-loupe-readme"
          >
            LOUPE README ↗
          </a>
          <a
            href="https://github.com/gastownhall/beads#readme"
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono normal-case tracking-normal hover:text-shell-fg transition-colors"
            title="BEADS CLI README on GitHub"
            data-testid="docs-beads-readme"
          >
            BEADS README ↗
          </a>
        </div>
      </div>
    </footer>
  );
}
