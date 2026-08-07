import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, fontWeight, radius } from '@/components/map/theme/tokens';

interface MapControlsProps {
  /** Current map zoom level. */
  zoom: number;
  minZoom: number;
  maxZoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onRecenter: () => void;
  /** Disabled until we have a GPS fix to recenter on. */
  recenterDisabled?: boolean;
}

/**
 * Floating cluster of map controls — zoom in/out and recenter-on-me — grouped
 * into a single card rather than separate floating buttons.
 */
export function MapControls({
  zoom,
  minZoom,
  maxZoom,
  onZoomIn,
  onZoomOut,
  onRecenter,
  recenterDisabled = false,
}: MapControlsProps) {
  const zoomInDisabled = zoom >= maxZoom;
  const zoomOutDisabled = zoom <= minZoom;

  return (
    <View style={styles.card}>
      <ControlButton
        label="+"
        accessibilityLabel="Zoom in"
        onPress={onZoomIn}
        disabled={zoomInDisabled}
      />
      <View style={styles.divider} />
      <ControlButton
        label="–"
        accessibilityLabel="Zoom out"
        onPress={onZoomOut}
        disabled={zoomOutDisabled}
      />
      <View style={styles.divider} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Recenter map on my location"
        accessibilityState={{ disabled: recenterDisabled }}
        onPress={onRecenter}
        disabled={recenterDisabled}
        style={({ pressed }) => [
          styles.row,
          pressed && styles.rowPressed,
          recenterDisabled && styles.rowDisabled,
        ]}
      >
        <View style={[styles.ring, recenterDisabled && styles.markDisabled]} />
        <View style={[styles.dot, recenterDisabled && styles.markDisabled]} />
      </Pressable>
    </View>
  );
}

function ControlButton({
  label,
  accessibilityLabel,
  onPress,
  disabled,
}: {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  disabled: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed, disabled && styles.rowDisabled]}
    >
      <Text style={[styles.glyph, disabled && styles.glyphDisabled]}>{label}</Text>
    </Pressable>
  );
}

const SIZE = 52;

const styles = StyleSheet.create({
  card: {
    width: SIZE,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  row: {
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowPressed: {
    backgroundColor: colors.surfaceMuted,
  },
  rowDisabled: {
    opacity: 0.6,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  glyph: {
    color: colors.accent,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.semibold,
    lineHeight: fontSize.xl,
  },
  glyphDisabled: {
    color: colors.textSecondary,
  },
  ring: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.accent,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  markDisabled: {
    borderColor: colors.textSecondary,
    backgroundColor: colors.textSecondary,
  },
});
