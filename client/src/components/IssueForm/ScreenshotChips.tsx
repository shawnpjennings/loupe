interface ScreenshotChipsProps {
  images: { path: string; markdownLink: string }[];
  onRemove?: (index: number) => void;
}

/** Extract a short display name from a markdown image link or file path */
function extractFilename(markdownLink: string): string {
  // Try to extract from markdown link format: ![alt](path/to/file.png)
  const mdMatch = markdownLink.match(/\]\(([^)]+)\)/);
  if (mdMatch) {
    const fullPath = mdMatch[1];
    const parts = fullPath.split('/');
    return parts[parts.length - 1];
  }
  // Fallback: just use the last segment of whatever string we have
  const parts = markdownLink.split('/');
  return parts[parts.length - 1];
}

export function ScreenshotChips({ images, onRemove }: ScreenshotChipsProps) {
  if (images.length === 0) return null;

  return (
    <div className="flex flex-col gap-1 mb-2" data-testid="screenshot-chips">
      <div className="flex flex-wrap gap-1">
        {images.map((img, i) => {
          const filename = extractFilename(img.markdownLink);
          return (
            <span
              key={i}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-mono bg-loupe-accent/20 text-loupe-accent rounded max-w-full"
              title={img.markdownLink}
              data-testid={`screenshot-chip-${i}`}
            >
              <span className="truncate max-w-[200px]">{filename}</span>
              {onRemove && (
                <button
                  onClick={() => onRemove(i)}
                  className="text-loupe-accent/60 hover:text-loupe-accent shrink-0"
                  aria-label={`Remove ${filename}`}
                  data-testid={`remove-screenshot-${i}`}
                >
                  x
                </button>
              )}
            </span>
          );
        })}
      </div>
      <span
        className="text-[10px] font-mono text-loupe-muted/70 truncate"
        data-testid="markdown-link"
      >
        {images[0].markdownLink}
      </span>
    </div>
  );
}
