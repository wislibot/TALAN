/**
 * ThemeContext — resolves the active palette (daylight or night) and exposes it to
 * components, plus a `makeStyles` helper so StyleSheets can react to the change.
 *
 * Why the app is no longer dark-only: sunlight legibility is this app's hardest
 * constraint, and a near-black UI is the worst case for it. `userInterfaceStyle` is
 * already "automatic" in app.json, so the OS setting drives the default and the user
 * can override it.
 *
 * NOTE: the override is session-scoped. Persisting it needs a storage dependency
 * (AsyncStorage or similar) that this project does not currently have.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';

// Not react-native's hook directly: the .web variant defers to 'light' until hydration,
// which is required because app.json renders web with output: 'static'.
import { useColorScheme } from '@/hooks/use-color-scheme';
import { palettes, type SchemeName, type ThemeColors } from '@/theme/tokens';

/** What the user picked. 'system' follows the OS. */
export type ThemePreference = SchemeName | 'system';

interface ThemeValue {
  colors: ThemeColors;
  /** The palette actually in use, after resolving 'system'. */
  scheme: SchemeName;
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [preference, setPreference] = useState<ThemePreference>('system');

  const scheme: SchemeName = preference === 'system' ? (system ?? 'light') : preference;

  const value = useMemo<ThemeValue>(
    () => ({ colors: palettes[scheme], scheme, preference, setPreference }),
    [scheme, preference]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}

/** The active palette. The common case — most components only need this. */
export function useColors(): ThemeColors {
  return useTheme().colors;
}

type AnyStyles = Record<string, ViewStyle | TextStyle | ImageStyle>;

/**
 * Theme-aware replacement for a module-level `StyleSheet.create`.
 *
 * Before:  const styles = StyleSheet.create({ card: { backgroundColor: colors.card } });
 * After:   const useStyles = makeStyles((c) => ({ card: { backgroundColor: c.card } }));
 *          ...then inside the component: const styles = useStyles();
 *
 * Keep the call at module level, exactly where StyleSheet.create used to sit, so the
 * factory is created once and only the palette lookup happens per render.
 */
export function makeStyles<T extends AnyStyles>(factory: (colors: ThemeColors) => T) {
  return function useStyles(): T {
    const colors = useColors();
    return useMemo(() => StyleSheet.create(factory(colors)) as T, [colors]);
  };
}

/** Convenience for the settings row that cycles Daylight / Night / System. */
export function useThemeCycle(): () => void {
  const { preference, setPreference } = useTheme();
  return useCallback(() => {
    const order: ThemePreference[] = ['system', 'light', 'dark'];
    setPreference(order[(order.indexOf(preference) + 1) % order.length]);
  }, [preference, setPreference]);
}
