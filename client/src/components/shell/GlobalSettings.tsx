import { useEffect, useRef } from 'react';
import type { ColorPalette, Theme } from '../../lib/appearance';
import { PALETTE_OPTIONS } from '../../lib/appearance';

interface GlobalSettingsProps {
  open: boolean;
  theme: Theme;
  palette: ColorPalette;
  onClose: () => void;
  onThemeChange: (theme: Theme) => void;
  onPaletteChange: (palette: ColorPalette) => void;
}

export function GlobalSettings({
  open,
  theme,
  palette,
  onClose,
  onThemeChange,
  onPaletteChange,
}: GlobalSettingsProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onPointer = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPointer);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={panelRef}
      className="absolute right-0 top-full mt-2 z-[300] w-72 rounded-lg border border-shell-border-soft bg-shell-bg shadow-lg p-4"
      data-testid="global-settings"
      role="dialog"
      aria-label="Global settings"
    >
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-[10px] font-body font-semibold uppercase tracking-[0.16em] text-shell-fg">
          Settings
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="text-shell-faint hover:text-shell-fg text-xs"
          aria-label="Close settings"
          data-testid="global-settings-close"
        >
          ✕
        </button>
      </div>

      <section className="mb-4">
        <h3 className="text-[10px] font-body font-medium uppercase tracking-wider text-shell-muted mb-2">
          Mode
        </h3>
        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Theme mode">
          {(['dark', 'light'] as const).map((mode) => {
            const active = theme === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onThemeChange(mode)}
                className={`px-2 py-1.5 rounded-md border text-xs font-body uppercase tracking-wider transition-colors ${
                  active
                    ? 'border-shell-fg bg-shell-fg text-shell-inv'
                    : 'border-shell-border-soft text-shell-fg hover:border-shell-border hover:bg-shell-wash'
                }`}
                data-testid={`settings-theme-${mode}`}
                aria-pressed={active}
              >
                {mode === 'dark' ? 'Dark' : 'Light'}
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <h3 className="text-[10px] font-body font-medium uppercase tracking-wider text-shell-muted mb-2">
          Palette
        </h3>
        <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Color palette">
          {PALETTE_OPTIONS.map((opt) => {
            const active = palette === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onPaletteChange(opt.id)}
                className={`flex items-center gap-3 w-full px-2 py-2 rounded-md border text-left uppercase tracking-wider transition-colors ${
                  active
                    ? 'border-loupe-accent bg-loupe-accent/10'
                    : 'border-shell-border-soft hover:border-shell-border hover:bg-shell-wash'
                }`}
                data-testid={`settings-palette-${opt.id}`}
                aria-pressed={active}
              >
                <span className="flex gap-0.5 shrink-0" aria-hidden>
                  {opt.swatches.map((color) => (
                    <span
                      key={color}
                      className="w-3 h-3 rounded-sm border border-shell-border-soft/50"
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-body text-shell-fg">{opt.label}</span>
                  <span className="block text-[10px] font-body text-shell-faint leading-snug">
                    {opt.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
