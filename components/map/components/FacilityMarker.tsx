import { Callout, ViewAnnotation } from '@maplibre/maplibre-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, fontWeight, radius, spacing } from '@/components/map/theme/tokens';
import { FACILITY_COLOR } from '../constants';
import type { FacilityPoint } from '../types';

/**
 * One facility on the map: a small coloured dot (generous invisible hit-area
 * around it for a reliable tap target) that reveals a styled popup with the
 * facility's name on tap. Built on `ViewAnnotation` + `Callout` — on Android,
 * `Marker` does not wire up `Callout` at all, `ViewAnnotation` does.
 */
export function FacilityMarker({ facility }: { facility: FacilityPoint }) {
  return (
    <ViewAnnotation
      id={facility.id}
      lngLat={[facility.lng, facility.lat]}
      anchor="bottom"
    >
      <View style={styles.hitArea}>
        <View style={styles.dot} />
      </View>
      <Callout>
        <View style={styles.popup}>
          <Text style={styles.popupText} numberOfLines={2}>
            {facility.name}
          </Text>
        </View>
      </Callout>
    </ViewAnnotation>
  );
}

const styles = StyleSheet.create({
  hitArea: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: radius.pill,
    backgroundColor: FACILITY_COLOR,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  popup: {
    minWidth: 100,
    maxWidth: 200,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  popupText: {
    color: colors.textPrimary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    textAlign: 'center',
  },
});
