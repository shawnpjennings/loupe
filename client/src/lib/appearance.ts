export type Theme = 'dark' | 'light';

/** Color palette — orthogonal to light/dark mode. */
export type ColorPalette = 'chalkboard' | 'carbon';

export const THEME_STORAGE_KEY = 'loupe-theme';
export const PALETTE_STORAGE_KEY = 'loupe-palette';

export interface PaletteOption {
  id: ColorPalette;
  label: string;
  description: string;
  /** Preview swatches for the settings picker */
  swatches: [string, string, string];
}

export const PALETTE_OPTIONS: PaletteOption[] = [
  {
    id: 'chalkboard',
    label: 'Chalk',
    description: 'Pure black & white — high contrast instrument',
    swatches: ['#000000', '#ffffff', '#666666'],
  },
  {
    id: 'carbon',
    label: 'Carbon',
    description: 'Warm neutrals, cream text, mustard accent',
    swatches: ['#090a0b', '#e8e2d9', '#c8a44a'],
  },
];

export function readStoredTheme(): Theme {
  if (typeof window === 'undefined') return 'dark';
  const stored = localStorage.getItem(THEME_STORAGE_KEY);
  return stored === 'light' ? 'light' : 'dark';
}

export function readStoredPalette(): ColorPalette {
  if (typeof window === 'undefined') return 'chalkboard';
  const stored = localStorage.getItem(PALETTE_STORAGE_KEY);
  return stored === 'carbon' ? 'carbon' : 'chalkboard';
}

export function applyAppearanceToDocument(theme: Theme, palette: ColorPalette): void {
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('data-palette', palette);
}
