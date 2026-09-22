import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, radius, spacing } from '@/components/map/theme/tokens';
import { NLSC_ATTRIBUTION, NLSC_ATTRIBUTION_EN, TRAIL_ATTRIBUTION } from '../constants';

/**
 * Always-visible data attribution. OpenStreetMap's licence (ODbL) requires the credit
 * to be shown on the map itself, and the NLSC relief's Open Government Data License
 * requires crediting its source — so these are persistent labels rather than a
 * tappable (i) button.
 *
 * The trails are OpenStreetMap data, and so is what the plain OSM_ATTRIBUTION line used
 * to credit, so one line covers both: TRAIL_ATTRIBUTION (which also names the licence)
 * replaces it here rather than printing "© OpenStreetMap contributors" twice.
 *
 * `lang` picks the NLSC line's language; this module stays free of the app's i18n, so
 * the caller passes it in. The OSM line is its standard wording in both.
 */
export function Attribution({ lang = 'zh' }: { lang?: 'en' | 'zh' }) {
  return (
    <View style={styles.container} pointerEvents="none">
      <Text style={styles.text}>{TRAIL_ATTRIBUTION}</Text>
      <Text style={styles.text}>{lang === 'en' ? NLSC_ATTRIBUTION_EN : NLSC_ATTRIBUTION}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.overlay,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  text: {
    color: colors.textInverse,
    fontSize: fontSize.xs,
  },
});
