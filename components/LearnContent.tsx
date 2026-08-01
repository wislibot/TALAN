/**
 * LearnContent — the "Before you head out" skill list, shared by the Learn tab and the
 * (future) Camping-101 gate's Learn page. Faithful to the prototype's `.group-card` +
 * `.learn-row` (accent icon, EN title + 中文 label, subtitle, chevron).
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from '@/components/Icon';
import { LEARN_TOPICS, type LearnTopic } from '@/data/mock';
import { useStrings } from '@/i18n';
import { colors, radius } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

const LEARN_ICONS: Record<LearnTopic['icon'], IconName> = {
  cloud: 'cloud',
  waves: 'waves',
  compass: 'compass',
  firstAid: 'firstAid',
  leaf: 'leaf',
};

export function LearnContent({ onPressTopic }: { onPressTopic?: (topic: LearnTopic) => void }) {
  const s = useStrings();
  return (
    <View style={styles.wrap}>
      <View style={styles.secHead}>
        <Icon name="book" size={16} color={colors.tsec} />
        <Text style={styles.secHeadText}>{s.learn.sectionHead}</Text>
      </View>

      <View style={styles.card}>
        {LEARN_TOPICS.map((topic, i) => (
          <Pressable
            key={topic.t}
            onPress={() => onPressTopic?.(topic)}
            accessibilityRole="button"
            accessibilityLabel={topic.t}
            style={[styles.row, i > 0 && styles.rowBorder]}>
            <View style={styles.rowIcon}>
              <Icon name={LEARN_ICONS[topic.icon]} size={20} color={colors.acc} />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>
                {topic.t} <Text style={styles.rowCn}>{topic.cn}</Text>
              </Text>
              <Text style={styles.rowSub}>{topic.s}</Text>
            </View>
            <Icon name="chevronRight" size={18} color={colors.tmut} />
          </Pressable>
        ))}
      </View>

      <View style={styles.note}>
        <Icon name="info" size={16} color={colors.tmut} />
        <Text style={styles.noteText}>{s.learn.note}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  secHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  secHeadText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.tsec, textTransform: 'uppercase', letterSpacing: 0.4 },

  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.line },
  rowIcon: { width: 20, alignItems: 'center' },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.tprim },
  rowCn: { fontFamily: fonts.medium, fontSize: 12, color: colors.tmut },
  rowSub: { fontFamily: fonts.regular, fontSize: 13, color: colors.tsec },

  note: { flexDirection: 'row', gap: 10, marginTop: 8, paddingHorizontal: 2 },
  noteText: { flex: 1, fontFamily: fonts.regular, fontSize: 12.5, color: colors.tmut, lineHeight: 18 },
});
