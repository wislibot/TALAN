/**
 * Token adapter for the vendored map module.
 *
 * The module came from Limardi's terrain_planner with its own palette (a blue accent
 * that is not Talan's). Rather than rewrite ten files of module-scope StyleSheets, this
 * keeps their token *names* and re-points the values at Talan's brand colours, so the
 * vendored code stays close to upstream and can still take their future changes.
 *
 * WHY THESE ARE FIXED RATHER THAN THEMED: this chrome sits on top of map tiles, which
 * have their own style independent of the app's light/dark setting — the same reason
 * Google's own map controls do not invert with the OS theme. Legibility here is against
 * the tiles, not against our background. Everything *outside* the map surface still uses
 * useColors() like the rest of the app.
 */
import { darkColors, lightColors } from '@/theme/tokens';

export const colors = {
  /** Talan's accent, not the original blue. */
  accent: lightColors.acc,
  accentPressed: lightColors.accDeep,
  danger: lightColors.danger,
  dangerPressed: darkColors.danger,
  success: lightColors.success,

  /** Surfaces & text, tuned for legibility over a map. */
  surface: lightColors.card,
  surfaceMuted: lightColors.bg,
  overlay: 'rgba(11, 13, 12, 0.72)',
  border: lightColors.line,
  track: '#CBD5E1',

  textPrimary: lightColors.tprim,
  textSecondary: lightColors.tsec,
  textInverse: '#FFFFFF',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

/** Sizes match Talan's scale where they line up; 11 is kept only for the tile credit. */
export const fontSize = {
  xs: 11,
  sm: 13,
  md: 15,
  lg: 18,
  xl: 22,
} as const;

export const fontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const;

export const theme = { colors, spacing, radius, fontSize, fontWeight } as const;

export type Theme = typeof theme;
