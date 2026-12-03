import { TOOL_SHORTCUTS } from './CaptureCanvas/types';

interface ShortcutsOverlayProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Every shortcut Loupe has. The README's "Keyboard Shortcuts" table lists the same
 * keys (e2e/specs/lo-xhai.spec.ts compares them), so change both together.
 */
const TOOL_NAMES: Record<string, string> = {
  select: 'Select',
  rect: 'Rectangle',
  arrow: 'Arrow',
  text: 'Text',
  freehand: 'Freehand',
  eraser: 'Eraser',
  number: 'Number',
  'numbered-rect': 'Numbered region',
};

const SHORTCUTS: { keys: string; desc: string }[] = [
  { keys: 'Ctrl+V', desc: 'Paste screenshot' },
  { keys: 'Ctrl+Enter', desc: 'Create / save bead' },
  { keys: 'Ctrl+S', desc: 'Save images' },
  { keys: 'Ctrl+Z', desc: 'Undo annotation' },
  { keys: 'Ctrl+Shift+Z', desc: 'Redo annotation' },
  { keys: 'Ctrl+K ⌘K', desc: 'Command palette' },
  { keys: '/', desc: 'Search beads' },
  ...Object.entries(TOOL_SHORTCUTS).map(([key, tool]) => ({
    keys: key.toUpperCase(),
    desc: `${TOOL_NAMES[tool] ?? tool} tool`,
  })),
  { keys: 'F11', desc: 'Focus mode' },
  { keys: 'Escape', desc: 'Exit focus / close a dialog' },
  { keys: '?', desc: 'Show shortcuts' },
];

export function ShortcutsOverlay({ isOpen, onClose }: ShortcutsOverlayProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-[1000]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="shortcuts-overlay"
    >
      <div className="float-card p-6 w-[380px] shadow-2xl">
        <h2 className="text-sm font-body font-medium text-shell-fg uppercase tracking-wider mb-4">
          Keyboard Shortcuts
        </h2>
        <div className="flex flex-col gap-1.5">
          {SHORTCUTS.map((s) => (
            <div
              key={s.keys}
              className="flex justify-between items-center"
              data-testid="shortcut-row"
              data-keys={s.keys}
            >
              <span className="text-xs font-body text-shell-fg">{s.desc}</span>
              <kbd className="text-[10px] font-mono text-shell-muted bg-shell-bg px-1.5 py-0.5 rounded border border-shell-border-soft">
                {s.keys.split(' ').join(' / ')}
              </kbd>
            </div>
          ))}
        </div>
        <p className="text-[10px] text-shell-faint mt-4 text-center font-mono">
          Press Escape or ? to close
        </p>
      </div>
    </div>
  );
}
