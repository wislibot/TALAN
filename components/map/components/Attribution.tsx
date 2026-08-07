import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, radius, spacing } from '@/components/map/theme/tokens';
import { OSM_ATTRIBUTION, TRAIL_ATTRIBUTION } from '../constants';

/**
 * Always-visible data attribution. OSM's licence requires the map credit to be
 * shown on the map itself, and the trail feed's Open Government Data License
 * requires crediting its source — so both are persistent labels rather than
 * MapLibre's tappable (i) button.
 */
export function Attribution() {
  return (
    <View style={styles.container} pointerEvents="none">
      <Text style={styles.text}>{OSM_ATTRIBUTION}</Text>
      <Text style={styles.text}>{TRAIL_ATTRIBUTION}</Text>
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
