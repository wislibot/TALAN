import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, fontWeight, radius, spacing } from '@/components/map/theme/tokens';
import { formatDistance } from '../route/gpx';
import type { RouteTrack } from '../types';
import { StatBadge } from './StatBadge';

/**
 * Route info card naming the active route, with distance (and ascent when the
 * GPX carries elevation) as separate stat badges. Sits in the top overlay row
 * beside the OSM attribution. `onClear` shows a × that deselects the route
 * (back to just-map).
 */
export function RouteChip({ track, onClear }: { track: RouteTrack; onClear?: () => void }) {
  const { distanceMeters, ascentMeters } = track.stats;

  return (
    <View style={styles.container}>
      <View style={styles.titleRow}>
        <Text style={styles.name} numberOfLines={1}>
          {track.name}
        </Text>
        {onClear ? (
          <Pressable
            onPress={onClear}
            accessibilityRole="button"
            accessibilityLabel="Clear selected route"
            hitSlop={8}
          >
            <Text style={styles.close}>✕</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.statsRow}>
        <StatBadge label="Distance" value={formatDistance(distanceMeters)} />
        {ascentMeters != null ? (
          <StatBadge label="Ascent" value={`↑${Math.round(ascentMeters)} m`} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    maxWidth: '90%',
    alignSelf: 'flex-start',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  name: {
    flexShrink: 1,
    color: colors.textPrimary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  close: {
    color: colors.textSecondary,
    fontSize: fontSize.md,
    paddingHorizontal: spacing.xs,
  },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
});
