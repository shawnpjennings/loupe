interface DraftBannerProps {
  savedAt: string;
  onRestore: () => void;
  onDismiss: () => void;
}

function formatTimestamp(isoString: string): string {
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return 'unknown time';
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMinutes = Math.floor(diffMs / 60_000);

    if (diffMinutes < 1) return 'just now';
    if (diffMinutes < 60) return `${diffMinutes}m ago`;

    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) return `${diffHours}h ago`;

    // Fallback to locale string for older drafts
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'unknown time';
  }
}

export function DraftBanner({ savedAt, onRestore, onDismiss }: DraftBannerProps) {
  const timeLabel = formatTimestamp(savedAt);

  return (
    <div
      className="flex items-center justify-between gap-2 px-3 py-2 mb-3 rounded border border-loupe-accent/60 bg-loupe-surface"
      data-testid="draft-banner"
    >
      <p className="text-xs font-body text-loupe-text truncate">
        Restore unsaved draft from <span className="font-mono text-loupe-accent">{timeLabel}</span>?
      </p>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          onClick={onRestore}
          className="px-2 py-1 text-[10px] font-body font-medium bg-loupe-accent text-loupe-bg rounded hover:opacity-90 transition-opacity uppercase tracking-wider"
          data-testid="draft-restore"
        >
          Restore
        </button>
        <button
          onClick={onDismiss}
          className="px-2 py-1 text-[10px] font-body text-loupe-muted hover:text-loupe-text transition-colors uppercase tracking-wider"
          data-testid="draft-dismiss"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
