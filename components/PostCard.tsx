/**
 * PostCard — a trip report in the community feed.
 *
 * Keeps the photo, but the payload underneath is trip *outcome* rather than vanity
 * metrics: did they get back, how long were they out, how much did they climb, and
 * — the reason to open the feed at all — what conditions should the next party know
 * about. Engagement is "found useful", because on a safety product the signal worth
 * rewarding is whether a report helped someone plan, not whether it was pretty.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import type { Post } from '@/data/mock';
import { useStrings } from '@/i18n';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { difficultyColorFor, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

export function PostCard({ post, onPress }: { post: Post; onPress?: () => void }) {
  const c = useColors();
  const s = useStrings();
  const styles = useStyles();
  const diff = difficultyColorFor(c)[post.difficulty];

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={[styles.avatar, { backgroundColor: post.avatar }]}>
          <Text style={styles.avatarText}>{post.initials}</Text>
        </View>
        <View style={styles.who}>
          <Text style={styles.name} numberOfLines={1}>{post.name}</Text>
          <Text style={styles.meta} numberOfLines={1}>{post.meta}</Text>
        </View>
        <View style={styles.grow} />
        {post.safe ? (
          <View style={[styles.chip, styles.chipIcon, { backgroundColor: tint(c.success) }]}>
            <Icon name="shield" size={12} color={c.success} />
            <Text style={[styles.chipText, { color: c.success }]}>{s.post.safe}</Text>
          </View>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel="More" hitSlop={10} style={styles.iconBtn}>
            <Icon name="more" size={20} color={c.tmut} />
          </Pressable>
        )}
      </View>

      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={post.title}>
        <LinearGradient colors={post.grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.photo}>
          <View style={[styles.chip, styles.chipOnPhoto, { backgroundColor: diff }]}>
            <Text style={[styles.chipText, styles.chipOnPhotoText]}>{post.difficulty}</Text>
          </View>
          {post.peakM ? <Text style={styles.peak}>{post.peakM.toLocaleString()}m</Text> : null}
        </LinearGradient>
      </Pressable>

      <Text style={styles.title}>{post.title}</Text>

      <View style={styles.loc}>
        <Icon name="pin" size={14} color={c.tsec} />
        <Text style={styles.locText} numberOfLines={1}>{post.loc}</Text>
      </View>

      <View style={styles.stats}>
        <Stat value={post.onTrail ?? post.dist} label={s.post.onTrail} />
        {post.gainM ? <Stat value={`↑${post.gainM.toLocaleString()}`} label={s.post.climbed} /> : null}
        {post.checkIns ? <Stat value={String(post.checkIns)} label={s.post.checkIns} /> : null}
      </View>

      {post.headsUp ? (
        <View style={styles.headsUp}>
          <Icon name="alertTriangle" size={16} color={c.warning} />
          <Text style={styles.headsUpText}>
            <Text style={styles.headsUpLabel}>{s.post.headsUp} </Text>
            {post.headsUp}
          </Text>
        </View>
      ) : null}

      <View style={styles.divider} />

      <View style={styles.actions}>
        <View style={styles.act}>
          <Icon name="check" size={16} color={c.tsec} />
          <Text style={styles.actText}>{post.likes} {s.post.useful}</Text>
        </View>
        <View style={styles.act}>
          <Icon name="comment" size={16} color={c.tsec} />
          <Text style={styles.actText}>{post.comments}</Text>
        </View>
        <View style={styles.grow} />
        <Pressable accessibilityRole="button" accessibilityLabel="Save" hitSlop={10} style={styles.iconBtn}>
          <Icon name="bookmark" size={18} color={c.tmut} />
        </Pressable>
      </View>
    </View>
  );
}

/** One cell of the stat strip. */
function Stat({ value, label }: { value: string; label: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue} numberOfLines={1}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={1}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: {
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 20,
    padding: 12,
    gap: 11,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  // Avatar swatches are fixed in both themes, so the initials keep a known
  // dark-on-bright pairing instead of following the palette.
  avatarText: { color: '#0B0D0C', ...type.captionMedium },
  who: { gap: 2, flexShrink: 1 },
  name: { ...type.label, color: c.tprim },
  meta: { ...type.caption, color: c.tmut },
  grow: { flex: 1 },
  iconBtn: { padding: 4 },

  photo: { height: 190, borderRadius: 16, overflow: 'hidden', justifyContent: 'flex-end' },
  chip: { height: 22, paddingHorizontal: 8, borderRadius: 8, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  chipIcon: { flexDirection: 'row', gap: 4 },
  chipOnPhoto: { position: 'absolute', left: 12, bottom: 12 },
  // Solid difficulty fill on the photo: a 17% tint has no contrast guarantee over an
  // arbitrary image, so the chip carries its own background and white text.
  chipOnPhotoText: { color: '#FFFFFF' },
  chipText: { ...type.captionMedium },
  peak: {
    position: 'absolute', right: 12, bottom: 14, color: '#fff', ...type.captionMedium,
    textShadowColor: 'rgba(0,0,0,0.75)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 },
  },

  title: { ...type.bodySemibold, color: c.tprim },
  loc: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  locText: { ...type.caption, color: c.tsec, flexShrink: 1 },

  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, backgroundColor: c.bg, borderRadius: 11, paddingVertical: 8, paddingHorizontal: 10, gap: 1 },
  statValue: { ...type.mono, fontSize: 14, color: c.tprim },
  statLabel: { ...type.caption, color: c.tmut },

  headsUp: { flexDirection: 'row', gap: 8, borderRadius: 11, padding: 10, backgroundColor: tint(c.warning, 0.14) },
  headsUpText: { ...type.label, color: c.warning, flex: 1 },
  headsUpLabel: { ...type.labelSemibold, color: c.warning },

  divider: { height: 1, backgroundColor: c.line },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  act: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actText: { ...type.caption, color: c.tsec },
}));
