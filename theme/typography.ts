/**
 * Typography — Manrope (Latin) with system CJK fallback, matching the prototype.
 *
 * NOTE (flagged): React Native has no CSS-style per-glyph font fallback. Manrope has no
 * CJK glyphs, so mixed strings like "Start trip 開始" render Latin in Manrope and let the
 * OS substitute its own CJK face (PingFang TC on iOS, Noto Sans CJK on Android) for the
 * Chinese glyphs. Noto Sans TC is also loaded for cases where we want to force it.
 */

export const fonts = {
  regular: 'Manrope_400Regular',
  medium: 'Manrope_500Medium',
  semibold: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
  extrabold: 'Manrope_800ExtraBold',
  // Explicit CJK face when a label is CJK-dominant.
  cjkRegular: 'NotoSansTC_400Regular',
  cjkMedium: 'NotoSansTC_500Medium',
  cjkBold: 'NotoSansTC_700Bold',
} as const;

/** Font map consumed by expo-font's useFonts() in the root layout. */
export type FontMap = Record<string, number>;
