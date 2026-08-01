/**
 * Stepper — port of the prototype's `stepperHTML(active)`: four equal segments, each a
 * track bar + label. Completed and active segments are accent-filled; upcoming are muted.
 */
import { StyleSheet, Text, View } from 'react-native';

import { useStrings } from '@/i18n';
import { colors } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

export function Stepper({ active }: { active: 0 | 1 | 2 | 3 }) {
  const s = useStrings();
  return (
    <View style={styles.stepper} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: 4, now: active + 1 }}>
      {s.trip.steps.map((label, i) => {
        const done = i < active;
        const isActive = i === active;
        return (
          <View key={label} style={styles.step}>
            <View style={[styles.track, (done || isActive) && styles.trackOn]} />
            <Text style={[styles.label, isActive && styles.labelActive]}>{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: { flex: 1, flexDirection: 'row', gap: 8 },
  step: { flex: 1, gap: 6 },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.line },
  trackOn: { backgroundColor: colors.acc },
  label: { fontFamily: fonts.semibold, fontSize: 11, color: colors.tmut },
  labelActive: { color: colors.acc },
});
