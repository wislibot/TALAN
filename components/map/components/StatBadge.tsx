import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, fontWeight, radius, spacing } from '@/components/map/theme/tokens';

/**
 * Compact value/label badge for surfacing a route or facility stat on a card
 * (distance, ascent, ...). Value on top, muted label below.
 */
export function StatBadge({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.container}>
      <Text style={styles.value} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  value: {
    color: colors.textPrimary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  label: {
    color: colors.textSecondary,
    fontSize: fontSize.xs,
    marginTop: 1,
  },
});
