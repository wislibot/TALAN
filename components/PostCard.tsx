/**
 * PostCard — the community feed card from the prototype (`.card`): author head,
 * gradient photo with difficulty chip + route thumb, title, location, stats row,
 * divider, and like/comment/save actions.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import type { Post } from '@/data/mock';
import { colors, difficultyColor, radius } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

/** difficulty tint background — matches the prototype's `color + '2b'` (~17% alpha). */
function chipBg(hex: string): string {
  return hex + '2b';
}

export function PostCard({ post, onPress }: { post: Post; onPress?: () => void }) {
  const diff = difficultyColor[post.difficulty];
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={[styles.avatar, { backgroundColor: post.avatar }]}>
          <Text style={styles.avatarText}>{post.initials}</Text>
        </View>
        <View style={styles.who}>
          <Text style={styles.name}>{post.name}</Text>
          <Text style={styles.meta}>{post.meta}</Text>
        </View>
        <View style={styles.grow} />
        <Pressable accessibilityRole="button" accessibilityLabel="More" hitSlop={8} style={styles.iconBtn}>
          <Icon name="more" size={20} color={colors.tmut} />
        </Pressable>
      </View>

      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={post.title}>
        <LinearGradient
          colors={post.grad}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.photo}>
          <View style={[styles.chip, styles.chipOnPhoto, { backgroundColor: chipBg(diff) }]}>
            <Text style={[styles.chipText, { color: diff }]}>{post.difficulty}</Text>
          </View>
          <View style={styles.thumb}>
            <Icon name="compass" size={22} color={colors.white} />
          </View>
        </LinearGradient>
      </Pressable>

      <Text style={styles.title}>{post.title}</Text>

      <View style={styles.loc}>
        <Icon name="pin" size={14} color={colors.tsec} />
        <Text style={styles.locText}>{post.loc}</Text>
      </View>

      <View style={styles.stats}>
        <Text style={styles.statText}>{post.dist}</Text>
        <Text style={styles.dot}>·</Text>
        <View style={[styles.chip, styles.chipSm, { backgroundColor: chipBg(diff) }]}>
          <Text style={[styles.chipText, { color: diff }]}>{post.difficulty}</Text>
        </View>
        <Text style={styles.dot}>·</Text>
        <Text style={styles.statText}>{post.date}</Text>
      </View>

      <View style={styles.divider} />

      <View style={styles.actions}>
        <View style={styles.act}>
          <Icon name="heart" size={16} color={colors.tmut} />
          <Text style={styles.actText}>{post.likes}</Text>
        </View>
        <View style={styles.act}>
          <Icon name="comment" size={16} color={colors.tmut} />
          <Text style={styles.actText}>{post.comments}</Text>
        </View>
        <View style={styles.grow} />
        <Pressable accessibilityRole="button" accessibilityLabel="Save" hitSlop={8} style={styles.iconBtn}>
          <Icon name="bookmark" size={18} color={colors.tmut} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 20,
    padding: 12,
    gap: 11,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#0B0D0C', fontFamily: fonts.bold, fontSize: 13 },
  who: { gap: 2, flexShrink: 1 },
  name: { fontFamily: fonts.semibold, fontSize: 14, color: colors.tprim },
  meta: { fontFamily: fonts.regular, fontSize: 12, color: colors.tmut },
  grow: { flex: 1 },
  iconBtn: { padding: 4 },

  photo: { height: 190, borderRadius: 16, overflow: 'hidden', justifyContent: 'flex-end' },
  chip: { height: 20, paddingHorizontal: 8, borderRadius: 8, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  chipOnPhoto: { position: 'absolute', left: 12, bottom: 12 },
  chipText: { fontFamily: fonts.semibold, fontSize: 11 },
  thumb: {
    position: 'absolute', right: 12, bottom: 12, width: 46, height: 46, borderRadius: 12,
    backgroundColor: 'rgba(30,34,31,0.92)', borderWidth: 1, borderColor: colors.line,
    alignItems: 'center', justifyContent: 'center',
  },

  title: { fontFamily: fonts.semibold, fontSize: 16, color: colors.tprim, lineHeight: 21 },
  loc: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  locText: { fontFamily: fonts.regular, fontSize: 13, color: colors.tsec, flexShrink: 1 },

  stats: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statText: { fontFamily: fonts.medium, fontSize: 12, color: colors.tsec },
  dot: { color: colors.tmut, fontSize: 12 },
  chipSm: { height: 18 },

  divider: { height: 1, backgroundColor: colors.line },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  act: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actText: { fontFamily: fonts.medium, fontSize: 12, color: colors.tmut },
});
