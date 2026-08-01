/**
 * Talan design tokens — ported 1:1 from the HTML prototype's CSS custom properties.
 * Single source of truth for color, spacing, and radius. Do not hardcode raw values
 * in screens/components; import from here.
 */

export const colors = {
  bg: '#0B0D0C',
  card: '#161917',
  raised: '#1E221F',
  line: '#2A2E2B',

  tprim: '#F2F4F2',
  tsec: '#A6ADA8',
  tmut: '#6E756F',

  acc: '#3FA35A',
  accInk: '#0B0D0C',
  accDeep: '#2E7D46',
  danger: '#E5544B',

  white: '#FFFFFF',

  /** difficulty scale */
  diffEasy: '#4FB477',
  diffModerate: '#E0A64B',
  diffHard: '#D5623E',
} as const;

/** difficulty label -> color */
export const difficultyColor: Record<string, string> = {
  Easy: colors.diffEasy,
  Moderate: colors.diffModerate,
  Hard: colors.diffHard,
};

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

/** shared page horizontal padding used across the prototype */
export const PAGE_PAD = 16;

export type ColorToken = keyof typeof colors;
