import { useState } from 'react';
import type { ColorPalette, Theme } from '../../lib/appearance';
import type { PanelId } from '../../hooks/usePanelLayout';
import type { ViewId } from '../../lib/viewModel';
import { ViewNav } from './ViewNav';
import { PanelNav } from './PanelNav';
import { GlobalSettings } from './GlobalSettings';
import { WorkspaceSwitcher } from '../Sidebar/WorkspaceSwitcher';
import { ChromeBtn } from './ChromeBtn';

/**
 * App header. Canvas-only actions (Save Images, Undo, Redo, Clear) live in the
 * Canvas panel's title bar, beside what they act on — in the header they pushed
 * the card onto a second row at 1280–1600px once an image was loaded (lo-ti8j).
 */
interface AppChromeProps {
  theme: Theme;
  palette: ColorPalette;
  onThemeChange: (theme: Theme) => void;
  onPaletteChange: (palette: ColorPalette) => void;
  /** The lit view — null during a temporary mix (lo-41lp). */
  currentView: ViewId | null;
  panelVisible: Record<PanelId, boolean>;
  onTogglePanel: (id: PanelId) => void;
  onToggleTheme: () => void;
  onLogoClick: () => void;
  onReset: () => void;
  onNewBead: () => void;
  /** "Reset this view" (lo-41lp). */
  onResetLayout: () => void;
  onSelectView: (view: ViewId) => void;
  /** Header workspace selector (lo-2yj6) — reports the active workspace on load and on switch. */
  onWorkspaceChange: (name: string, path: string) => void;
  /** Live-updates status for the dot beside the workspace name (lo-75f7). */
  isLive: boolean;
}

export function AppChrome({
  theme,
  palette,
  onThemeChange,
  onPaletteChange,
  currentView,
  panelVisible,
  onTogglePanel,
  onToggleTheme,
  onLogoClick,
  onReset,
  onNewBead,
  onResetLayout,
  onSelectView,
  onWorkspaceChange,
  isLive,
}: AppChromeProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <header className="shrink-0 px-3 pt-3 pb-2" data-testid="app-chrome">
      <div className="float-card app-chrome-card min-h-12 flex items-center w-full px-4 gap-3 flex-wrap py-1.5">
        <button
          type="button"
          onClick={onLogoClick}
          className="flex items-center gap-2 shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
          title="Back to new issue"
          data-testid="logo-home"
        >
          {palette === 'carbon' && (
            <img
              src="/loupe-logo.svg"
              alt=""
              width={24}
              height={24}
              className="block"
              data-testid="app-chrome-logo"
            />
          )}
          <span className="text-[13px] font-sans font-semibold uppercase tracking-[0.06em] text-shell-fg">
            Loupe
          </span>
        </button>

        <WorkspaceSwitcher onWorkspaceChange={onWorkspaceChange} isLive={isLive} />

        <div className="flex items-center gap-3 ml-auto min-w-0 flex-wrap">
          <ViewNav currentView={currentView} onSelectView={onSelectView} />
          <PanelNav
            visible={panelVisible}
            onTogglePanel={onTogglePanel}
            onResetView={onResetLayout}
          />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <ChromeBtn
            onClick={onReset}
            testId="reset-btn"
            title="Clear the workspace and start a new bead (does not change panel layout)"
          >
            Reset
          </ChromeBtn>
          <button
            type="button"
            onClick={onNewBead}
            className="px-3 py-1.5 bg-loupe-accent text-shell-inv text-xs font-body font-semibold uppercase tracking-wider rounded-lg hover:opacity-90 transition-opacity"
            data-testid="create-bead-btn"
          >
            New Bead
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="w-8 h-8 flex items-center justify-center rounded text-sm text-shell-muted hover:text-shell-fg hover:bg-shell-wash transition-colors"
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            data-testid="theme-toggle"
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? '☀' : '☾'}
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setSettingsOpen((o) => !o)}
              className="w-8 h-8 flex items-center justify-center rounded text-sm text-shell-muted hover:text-shell-fg hover:bg-shell-wash transition-colors"
              title="Global settings"
              data-testid="global-settings-toggle"
              aria-label="Global settings"
              aria-expanded={settingsOpen}
            >
              ⚙
            </button>
            <GlobalSettings
              open={settingsOpen}
              theme={theme}
              palette={palette}
              onClose={() => setSettingsOpen(false)}
              onThemeChange={onThemeChange}
              onPaletteChange={onPaletteChange}
            />
          </div>
        </div>
      </div>
    </header>
  );
}
