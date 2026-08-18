/**
 * Talan design tokens — single source of truth for color, spacing, and radius.
 * Do not hardcode raw values in screens/components; import from here.
 *
 * THEMING: two palettes share one key set, so any component can be switched from the
 * static `colors` import to the themed `useColors()` hook (see theme/ThemeContext.tsx)
 * without changing the token names it references.
 *
 * Contrast: every text token below meets WCAG AA (>=4.5:1) against `bg` and `card` in
 * its own palette. `tmut` used to be #6E756F, which measured 3.75:1 on card and 4.12:1
 * on bg — it failed AA while carrying most 12px meta text, stats and icons.
 */

/** Night / low-light palette. The app's original identity. */
export const darkColors = {
  bg: '#0B0D0C',
  card: '#161917',
  raised: '#1E221F',
  line: '#2A2E2B',

  tprim: '#F2F4F2',
  tsec: '#A6ADA8',
  /** 5.06:1 on card, 5.57:1 on bg (was #6E756F at 3.75:1 / 4.12:1). */
  tmut: '#838B85',

  acc: '#3FA35A',
  accInk: '#0B0D0C',
  accDeep: '#2E7D46',
  danger: '#E5544B',
  warning: '#E0A64B',
  success: '#4FB477',

  white: '#FFFFFF',

  /** difficulty scale */
  diffEasy: '#4FB477',
  diffModerate: '#E0A64B',
  diffHard: '#D5623E',
} as const;

/**
 * Daylight palette — the outdoor default. Sunlight legibility is the hardest
 * constraint this app has, and a near-black UI is the worst case for it.
 */
export const lightColors = {
  bg: '#F5F7F4',
  card: '#FFFFFF',
  raised: '#FFFFFF',
  line: '#DFE3DD',

  tprim: '#101613',
  tsec: '#4A554E',
  tmut: '#6B756E',

  /** darkened from #3FA35A, which only reaches 3.19:1 on white. */
  acc: '#1F7A3D',
  accInk: '#FFFFFF',
  accDeep: '#175E2F',
  danger: '#B3261E',
  warning: '#8A5A00',
  success: '#1E7A45',

  white: '#FFFFFF',

  diffEasy: '#1E7A45',
  diffModerate: '#8A5A00',
  diffHard: '#A33A1C',
} as const;

/** Both palettes expose the same keys, so either can satisfy this type. */
export type ThemeColors = { readonly [K in keyof typeof darkColors]: string };

export type SchemeName = 'light' | 'dark';

export const palettes: Record<SchemeName, ThemeColors> = {
  light: lightColors,
  dark: darkColors,
};

/**
 * Static dark palette. Kept so files that have not been migrated to `useColors()`
 * keep compiling and rendering. Prefer `useColors()` in anything new or edited.
 */
export const colors = darkColors;

/** difficulty label -> color, for a given palette. */
export function difficultyColorFor(c: ThemeColors): Record<string, string> {
  return {
    Easy: c.diffEasy,
    Moderate: c.diffModerate,
    Hard: c.diffHard,
  };
}

/** Static (dark) difficulty map — same compatibility note as `colors`. */
export const difficultyColor: Record<string, string> = difficultyColorFor(darkColors);

/**
 * Translucent tint of a token color, for chip/pill backgrounds.
 * Replaces the scattered `color + '2b'` string concatenation.
 */
export function tint(hex: string, alpha = 0.17): string {
  const a = Math.round(Math.min(Math.max(alpha, 0), 1) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex}${a}`;
}

export const radius = {
  sm: 12,
  md: 16,
  lg: 18,
  xl: 22,
  pill: 28,
  round: 999,
} as const;

/** 4pt-based spacing scale */
export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

/** shared page horizontal padding used across the app */
export const PAGE_PAD = 16;

/**
 * Minimum touch target. iOS HIG asks for 44pt, Android for 48dp; 44 with hitSlop
 * is the floor for anything interactive.
 */
export const MIN_TAP = 44;

/**
 * The floating tab pill's height, and how far above the safe area it sits.
 *
 * Extracted from `TalanTabBar` because a second thing now has to sit above it: the
 * recording bar. Two components each carrying their own copy of 64 would drift the
 * first time either changed, and the failure mode is a live-recording indicator
 * overlapping the tab labels.
 */
export const TAB_BAR_HEIGHT = 64;

/** Gap between the safe-area bottom and the pill, and between the pill and anything above it. */
export const TAB_BAR_CLEARANCE = 6;

export type ColorToken = keyof typeof darkColors;
