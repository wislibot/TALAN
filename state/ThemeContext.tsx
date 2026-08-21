/**
 * ThemeContext — resolves the active palette (daylight or night) and exposes it to
 * components, plus a `makeStyles` helper so StyleSheets can react to the change.
 *
 * Why the app is no longer dark-only: sunlight legibility is this app's hardest
 * constraint, and a near-black UI is the worst case for it. `userInterfaceStyle` is
 * already "automatic" in app.json, so the OS setting drives the default and the user
 * can override it.
 *
 * The override persists — see state/preferences.ts. It is read synchronously so the
 * first frame is already correct rather than corrected a moment later.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';

// Not react-native's hook directly: the .web variant defers to 'light' until hydration,
// which is required because app.json renders web with output: 'static'.
import { useColorScheme } from '@/hooks/use-color-scheme';
import {
  BASEMAP_KEY,
  PITCH3D_KEY,
  readPreference,
  TERRAIN_KEY,
  THEME_KEY,
  writePreference,
} from '@/state/preferences';
import { palettes, type SchemeName, type ThemeColors } from '@/theme/tokens';

/** What the user picked. 'system' follows the OS. */
export type ThemePreference = SchemeName | 'system';

interface ThemeValue {
  colors: ThemeColors;
  /** The palette actually in use, after resolving 'system'. */
  scheme: SchemeName;
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
  /**
   * Whether maps draw hillshading.
   *
   * Appearance state rather than map state, which is why it lives here: a tester
   * found the relief physically uncomfortable, and that varies genuinely between
   * people. The right answer to "this makes me dizzy" is a switch they control,
   * not a value chosen on their behalf.
   */
  terrain: TerrainSetting;
  setTerrain: (t: TerrainSetting) => void;
  /**
   * Which ground the maps draw.
   *
   * The elevation tint is right in the high mountains, where a screen spans thousands
   * of metres and the colour carries real information. In the low hills it spans one
   * colour band and carries none, and that is where imagery wins. Neither is correct
   * everywhere, which is why this is a switch and not a rule.
   */
  basemap: BasemapSetting;
  setBasemap: (b: BasemapSetting) => void;
  /**
   * Whether full-screen maps tilt into 3D.
   *
   * Full-screen only. On a 172pt trip card a pitched camera throws away most of the
   * frame to sky and horizon, which is the opposite of what a thumbnail is for.
   */
  pitch3d: Pitch3dSetting;
  setPitch3d: (p: Pitch3dSetting) => void;
}

/** Hillshading on or off. Default on — relief earns its place on a hiking map. */
export type TerrainSetting = 'on' | 'off';

/**
 * Terrain tint or aerial imagery. Default terrain, and deliberately.
 *
 * No mapping app defaults to satellite, for the reason that matters most here: under
 * Taiwan's canopy the trail is invisible from above. Imagery shows you the forest;
 * the drawn map shows you the way through it.
 */
export type BasemapSetting = 'terrain' | 'satellite';

/**
 * Tilted terrain view, or flat. Default off.
 *
 * 3D reads beautifully in a screenshot and costs you the one thing a map is for: with the
 * camera pitched, distance along the ground stops being distance on the screen, and near
 * ground eats far ground. Worth having, not worth defaulting to.
 */
export type Pitch3dSetting = 'on' | 'off';

const ThemeContext = createContext<ThemeValue | null>(null);

const PREFERENCES: readonly ThemePreference[] = ['system', 'light', 'dark'];
const TERRAIN_VALUES: readonly TerrainSetting[] = ['on', 'off'];
const BASEMAP_VALUES: readonly BasemapSetting[] = ['terrain', 'satellite'];
const PITCH3D_VALUES: readonly Pitch3dSetting[] = ['on', 'off'];

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  // Read back synchronously so the first frame is already in the chosen theme.
  // Anything async here shows the wrong palette and then corrects it, which on a
  // phone opened in the dark is a flash of white at the worst possible moment.
  const [preference, setPreferenceState] = useState<ThemePreference>(() =>
    readPreference(THEME_KEY, PREFERENCES, 'system')
  );

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    writePreference(THEME_KEY, next);
  }, []);

  // Also synchronous. Drawing relief for even one frame at somebody who turned it
  // off because it made them unwell is the failure this avoids.
  const [terrain, setTerrainState] = useState<TerrainSetting>(() =>
    readPreference(TERRAIN_KEY, TERRAIN_VALUES, 'on')
  );

  const setTerrain = useCallback((next: TerrainSetting) => {
    setTerrainState(next);
    writePreference(TERRAIN_KEY, next);
  }, []);

  const [basemap, setBasemapState] = useState<BasemapSetting>(() =>
    readPreference(BASEMAP_KEY, BASEMAP_VALUES, 'terrain')
  );

  const setBasemap = useCallback((next: BasemapSetting) => {
    setBasemapState(next);
    writePreference(BASEMAP_KEY, next);
  }, []);

  const [pitch3d, setPitch3dState] = useState<Pitch3dSetting>(() =>
    readPreference(PITCH3D_KEY, PITCH3D_VALUES, 'off')
  );

  const setPitch3d = useCallback((next: Pitch3dSetting) => {
    setPitch3dState(next);
    writePreference(PITCH3D_KEY, next);
  }, []);

  const scheme: SchemeName = preference === 'system' ? (system ?? 'light') : preference;

  const value = useMemo<ThemeValue>(
    () => ({
      colors: palettes[scheme],
      scheme,
      preference,
      setPreference,
      terrain,
      setTerrain,
      basemap,
      setBasemap,
      pitch3d,
      setPitch3d,
    }),
    [
      scheme,
      preference,
      setPreference,
      terrain,
      setTerrain,
      basemap,
      setBasemap,
      pitch3d,
      setPitch3d,
    ]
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

// A `useThemeCycle()` helper used to live here, for a settings row that stepped
// through Auto → Light → Dark on each tap. Nothing ever called it, and the control
// that now exists in the Profile tab is three radio pills instead: a cycle button
// hides which of the three you are currently on, and "what is this set to" is
// exactly the question someone is asking when they go looking for it.
