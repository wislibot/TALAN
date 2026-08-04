/**
 * Typography — Manrope (Latin) with system CJK fallback.
 *
 * NOTE: React Native has no CSS-style per-glyph font fallback. Manrope has no CJK
 * glyphs, so mixed strings like "Start trip 開始" render Latin in Manrope and let the
 * OS substitute its own CJK face (PingFang TC on iOS, Noto Sans CJK on Android) for
 * the Chinese glyphs. That fallback is good on both platforms, which is why only
 * Manrope is bundled — it keeps startup light.
 */

import { Platform, type TextStyle } from 'react-native';

export const fonts = {
  regular: 'Manrope_400Regular',
  medium: 'Manrope_500Medium',
  semibold: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
  extrabold: 'Manrope_800ExtraBold',
  /**
   * Explicit CJK faces. NOT loaded by default — `app/_layout.tsx` only loads Manrope.
   * Using these without adding them to that useFonts() map renders nothing, so either
   * load them there first or keep relying on the OS fallback described above.
   */
  cjkRegular: 'NotoSansTC_400Regular',
  cjkMedium: 'NotoSansTC_500Medium',
  cjkBold: 'NotoSansTC_700Bold',
} as const;

/**
 * Tabular/monospace face for values that must stay column-aligned and be readable
 * aloud in a hurry: GPS coordinates, countdowns, timestamps, elevations.
 */
export const monoFont = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
}) as string;

/**
 * The type scale. Every text style in the app should come from here rather than
 * an inline fontSize — the previous ad-hoc values (11, 12, 13, 13.5, 14, 15, 16,
 * 16.5, 17, 21, 24) are what made spacing and rhythm drift between screens.
 *
 * 12 is the floor. Nothing smaller ships, because the app is meant to be usable by
 * all ages and in bad light.
 */
export const type = {
  display: { fontFamily: fonts.extrabold, fontSize: 24, lineHeight: 30 },
  title: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26 },
  heading: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23 },

  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  bodyMedium: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 22 },
  bodySemibold: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 22 },

  label: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
  labelSemibold: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18 },

  caption: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
  captionMedium: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },

  /** ALL-CAPS section eyebrow. */
  overline: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },

  /** Numeric readouts. */
  mono: { fontFamily: monoFont, fontSize: 13, lineHeight: 18 },
  monoLarge: { fontFamily: monoFont, fontSize: 19, lineHeight: 25 },
  /** The active-trip countdown. */
  monoDisplay: { fontFamily: monoFont, fontSize: 38, lineHeight: 42 },
} as const satisfies Record<string, TextStyle>;

export type TypeToken = keyof typeof type;

/** Font map consumed by expo-font's useFonts() in the root layout. */
export type FontMap = Record<string, number>;
