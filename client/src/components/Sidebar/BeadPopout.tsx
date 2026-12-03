import { useState, useEffect, useRef, useCallback } from 'react';
import { getBead } from '../../lib/api';
import type { BeadDetail } from '../../lib/api';

interface BeadPopoutProps {
  beadId: string;
  anchorRect: DOMRect | null;
  onDismiss: () => void;
}

/**
 * Floating popout that shows bead description and creation date on hover.
 * Positioned to the right of the anchor element (or left if it would overflow).
 */
export function BeadPopout({ beadId, anchorRect, onDismiss }: BeadPopoutProps) {
  const [bead, setBead] = useState<BeadDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const popoutRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    setBead(null);

    getBead(beadId)
      .then((data) => {
        if (!cancelled) {
          setBead(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [beadId]);

  // Position calculation
  const getPosition = useCallback((): React.CSSProperties => {
    if (!anchorRect) return { display: 'none' };

    const popoutWidth = 280;
    const popoutMaxHeight = 200;
    const gap = 8;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    // Default: position to the right of the sidebar
    let left = anchorRect.right + gap;
    let top = anchorRect.top;

    // If it would overflow right, position to the left of the anchor
    if (left + popoutWidth > viewportWidth - 16) {
      left = anchorRect.left - popoutWidth - gap;
    }

    // If it would overflow bottom, shift up
    if (top + popoutMaxHeight > viewportHeight - 16) {
      top = viewportHeight - popoutMaxHeight - 16;
    }

    // Don't go above viewport
    if (top < 16) {
      top = 16;
    }

    return {
      position: 'fixed',
      left: `${left}px`,
      top: `${top}px`,
      width: `${popoutWidth}px`,
      // Above the focused-panel band (this popout portals to <body>, so it
      // competes with panels in the root stacking context). See index.css scale.
      zIndex: 400,
    };
  }, [anchorRect]);

  const formatDate = (dateStr: string): string => {
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  /** Strip markdown images and limit to ~150 chars */
  const truncateDescription = (desc: string): string => {
    // Remove markdown image syntax
    let cleaned = desc.replace(/!\[.*?\]\(.*?\)/g, '').trim();
    // Remove markdown link syntax, keep text
    cleaned = cleaned.replace(/\[([^\]]*)\]\(.*?\)/g, '$1');
    // Remove heading markers
    cleaned = cleaned.replace(/^#{1,6}\s+/gm, '');
    // Collapse whitespace
    cleaned = cleaned.replace(/\s+/g, ' ').trim();

    if (cleaned.length <= 150) return cleaned;
    return cleaned.slice(0, 147) + '...';
  };

  return (
    <div
      ref={popoutRef}
      style={getPosition()}
      className="bg-[#1a1c1b] border border-loupe-accent/40 rounded-lg shadow-lg shadow-black/50 p-3 pointer-events-none"
      data-testid={`bead-popout-${beadId}`}
      onMouseEnter={onDismiss}
    >
      {loading && (
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 border border-loupe-accent/50 border-t-loupe-accent rounded-full animate-spin" />
          <span className="text-xs font-body text-loupe-muted">Loading...</span>
        </div>
      )}

      {error && <p className="text-xs font-body text-loupe-muted">Could not load details</p>}

      {bead && !loading && (
        <>
          {/* Bead ID + date header */}
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-mono text-loupe-accent">{bead.id}</span>
            <span className="text-[10px] font-body text-loupe-muted">
              {formatDate(bead.created_at)}
            </span>
          </div>

          {/* Description */}
          {bead.description ? (
            <p className="text-xs font-body text-loupe-text leading-relaxed">
              {truncateDescription(bead.description)}
            </p>
          ) : (
            <p className="text-xs font-body text-loupe-muted italic">No description</p>
          )}

          {/* Priority + Owner row */}
          <div className="flex items-center gap-2 mt-2 pt-2 border-t border-loupe-border/30">
            <span className="text-[10px] font-mono text-loupe-muted">P{bead.priority}</span>
            {bead.owner && bead.owner !== 'unassigned' && (
              <span className="text-[10px] font-body text-loupe-muted">{bead.owner}</span>
            )}
            {bead.labels && bead.labels.length > 0 && (
              <div className="flex gap-1 flex-wrap ml-auto">
                {bead.labels.slice(0, 3).map((label) => (
                  <span
                    key={label}
                    className="text-[9px] font-body px-1 py-0.5 rounded bg-loupe-slate/30 text-loupe-muted"
                  >
                    {label}
                  </span>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
