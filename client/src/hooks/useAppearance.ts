import { useCallback, useEffect, useState } from 'react';
import {
  applyAppearanceToDocument,
  readStoredPalette,
  readStoredTheme,
  PALETTE_STORAGE_KEY,
  THEME_STORAGE_KEY,
  type ColorPalette,
  type Theme,
} from '../lib/appearance';

export type { ColorPalette, Theme };

/** Light/dark mode + color palette — persisted to localStorage on `<html>`. */
export function useAppearance() {
  const [theme, setThemeState] = useState<Theme>(readStoredTheme);
  const [palette, setPaletteState] = useState<ColorPalette>(readStoredPalette);

  useEffect(() => {
    applyAppearanceToDocument(theme, palette);
    localStorage.setItem(THEME_STORAGE_KEY, theme);
    localStorage.setItem(PALETTE_STORAGE_KEY, palette);
  }, [theme, palette]);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
  }, []);

  const setPalette = useCallback((next: ColorPalette) => {
    setPaletteState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((t) => (t === 'dark' ? 'light' : 'dark'));
  }, []);

  return { theme, palette, setTheme, setPalette, toggleTheme };
}
