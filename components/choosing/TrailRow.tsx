/**
 * TrailRow — port of the prototype's `trailRow()`: gradient thumb with a save toggle,
 * name/location, star rating, and a difficulty + length + time stat line. Shared by the
 * sheet's trail list and the search overlay's recent/saved lists.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import type { Trail } from '@/data/mock';
import { colors, difficultyColor } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

interface TrailRowProps {
  trail: Trail;
  onPress: (trail: Trail) => void;
  /** search-overlay variant uses tighter horizontal padding */
  compact?: boolean;
}

export function TrailRow({ trail, onPress, compact }: TrailRowProps) {
  const [saved, setSaved] = useState(false);
  const diff = difficultyColor[trail.diff];

  return (
    <Pressable
      onPress={() => onPress(trail)}
      accessibilityRole="button"
      accessibilityLabel={`${trail.name}, ${trail.loc}`}
      style={[styles.row, compact && styles.rowCompact]}>
      <LinearGradient
        colors={trail.grad}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.photo}>
        <Pressable
          onPress={() => setSaved((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={saved ? `Remove ${trail.name} from saved` : `Save ${trail.name}`}
          accessibilityState={{ selected: saved }}
          hitSlop={6}
          style={styles.save}>
          <Icon name="bookmark" size={15} color={saved ? colors.acc : '#fff'} />
        </Pressable>
      </LinearGradient>

      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>{trail.name}</Text>
        <Text style={styles.loc}>{trail.loc}</Text>
        <View style={styles.rate}>
          <Icon name="star" size={14} color={colors.acc} />
          <Text style={styles.rateNum}>{trail.rating}</Text>
          <Text style={styles.rateRevs}>({trail.revs})</Text>
        </View>
        <View style={styles.stats}>
          <View style={[styles.chip, { backgroundColor: diff + '2b' }]}>
            <Text style={[styles.chipText, { color: diff }]}>{trail.diff}</Text>
          </View>
          <Text style={styles.dot}>·</Text>
          <Text style={styles.statText}>{trail.len}</Text>
          <Text style={styles.dot}>·</Text>
          <Text style={styles.statText}>{trail.time}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, padding: 14, borderBottomWidth: 1, borderBottomColor: colors.line },
  rowCompact: { paddingHorizontal: 2 },
  photo: { width: 104, height: 82, borderRadius: 14, overflow: 'hidden' },
  save: {
    position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: 13,
    backgroundColor: 'rgba(11,13,12,0.5)', alignItems: 'center', justifyContent: 'center',
  },
  info: { flex: 1, gap: 3 },
  name: { fontFamily: fonts.semibold, fontSize: 15, color: colors.tprim },
  loc: { fontFamily: fonts.regular, fontSize: 12, color: colors.tmut },
  rate: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  rateNum: { fontFamily: fonts.semibold, fontSize: 12, color: colors.tprim },
  rateRevs: { fontFamily: fonts.medium, fontSize: 12, color: colors.tsec },
  stats: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 2 },
  chip: { height: 20, paddingHorizontal: 8, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontFamily: fonts.semibold, fontSize: 11 },
  statText: { fontFamily: fonts.regular, fontSize: 12, color: colors.tsec },
  dot: { color: colors.tmut, fontSize: 12 },
});
