import { useAppearance } from './useAppearance';

export type { Theme } from '../lib/appearance';

/** @deprecated Prefer useAppearance — kept for existing imports */
export function useTheme() {
  const { theme, setTheme, toggleTheme } = useAppearance();
  return { theme, setTheme, toggleTheme };
}
