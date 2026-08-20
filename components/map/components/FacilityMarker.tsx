import { MarkerView } from '@rnmapbox/maps';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, fontWeight, radius, spacing } from '@/components/map/theme/tokens';
import { FACILITY_COLOR } from '../constants';
import type { FacilityPoint } from '../types';

/**
 * One facility on the map: a small coloured dot (generous invisible hit-area
 * around it for a reliable tap target) that reveals a styled popup with the
 * facility's name on tap.
 *
 * Built on `MarkerView` with the popup as an ordinary React child rather than a
 * `Callout`. The MapLibre version needed `ViewAnnotation` specifically because Android's
 * `Marker` did not wire callouts up at all; here the children are plain React Native
 * views, so a `useState` toggle does the job and there is no native callout to
 * misbehave on one platform.
 */
export function FacilityMarker({ facility }: { facility: FacilityPoint }) {
  const [open, setOpen] = useState(false);

  return (
    <MarkerView
      id={facility.id}
      coordinate={[facility.lng, facility.lat]}
      anchor={{ x: 0.5, y: 1 }}
      allowOverlap>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={facility.name}>
        {open ? (
          <View style={styles.popup}>
            <Text style={styles.popupText} numberOfLines={2}>
              {facility.name}
            </Text>
          </View>
        ) : null}
        <View style={styles.hitArea}>
          <View style={styles.dot} />
        </View>
      </Pressable>
    </MarkerView>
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
