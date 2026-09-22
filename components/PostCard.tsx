/**
 * PostCard — a trail-condition report in the community feed.
 *
 * Keeps the photo slot, but the payload underneath is trip *outcome* rather than vanity
 * metrics: did they get back, how long were they out, how often did they report in, and
 * — the reason to open the feed at all — what conditions should the next party know
 * about. Engagement is "found useful", because on a safety product the signal worth
 * rewarding is whether a report helped someone plan, not whether it was pretty.
 *
 * That design predates the feed being real, and it survived the change intact. What
 * changed is where the numbers come from, and two of them stopped existing:
 *
 * **Distance and ascent, but only when they were measured.** They were dropped when the
 * feed went live, because a report from a planned trip has no recording behind it and
 * the trail's *published* length was sitting right there ready to fill the gap silently
 * — a planned figure rendered as a measured one being the single kind of lie a safety
 * app cannot afford. A freeroam report DOES carry real figures, accumulated by the
 * recorder over accepted fixes, so they are shown for those and stay absent for the
 * rest. The card never states a number nobody walked.
 *
 * **No comment count.** There is no comment screen. A number that leads nowhere is the
 * same defect as the mock feed it replaced, so it is gone rather than aspirational.
 *
 * The gradient is still a gradient. Photos were deliberately left out of this pass, and
 * a trail's own colour ramp reads as a deliberate treatment rather than a missing image.
 *
 * **A report may have no trail at all.** Freeroam is walking somewhere that is not in a
 * catalogue, which is the whole point of it, so `trail` is null and `place` carries the
 * name instead. Everything the trail would have supplied — a difficulty grade, a peak
 * height, a colour ramp — is simply absent rather than invented.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { formatDistance } from '@/components/record/RecordStats';
import { useLocalizeTrail } from '@/hooks/use-localize-trail';
import { useStrings } from '@/i18n';
import type { FeedReport } from '@/lib/feed';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { difficultyColorFor, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

/** Fallback ramp for a report whose trail snapshot predates gradients. */
const FALLBACK_GRAD: [string, string] = ['#24413A', '#0E1A16'];

/**
 * `2h ago`, in whichever language is loaded.
 *
 * Local and approximate on purpose. A report is read to decide whether it is still
 * current, and "3d ago" answers that better than a timestamp the reader has to subtract
 * today's date from.
 */
function ago(iso: string, s: ReturnType<typeof useStrings>): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return '';
  const mins = Math.max(0, Math.round((Date.now() - then) / 60_000));
  if (mins < 2) return s.post.justNow;
  if (mins < 60) return s.post.minutesAgo.replace('{n}', String(mins));
  const hours = Math.floor(mins / 60);
  if (hours < 24) return s.post.hoursAgo.replace('{n}', String(hours));
  return s.post.daysAgo.replace('{n}', String(Math.floor(hours / 24)));
}

/** `4h 20m` out. Wall clock from setting off to closing out. */
function outFor(ms: number, s: ReturnType<typeof useStrings>): string {
  const mins = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(mins / 60);
  return h > 0
    ? s.profile.spanHm.replace('{h}', String(h)).replace('{m}', String(mins % 60))
    : s.profile.spanM.replace('{m}', String(mins));
}

/** Initials for the avatar. Falls back to a dash rather than an empty circle. */
function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '—';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * A stable colour per author.
 *
 * Derived from the user id rather than stored, so it is consistent across devices and
 * costs no column. Not meaningful — just a way to tell two cards apart at a glance.
 */
const AVATARS = ['#3FA35A', '#E0A64B', '#2FA0C4', '#8B6FE0', '#4FB477', '#D2705C'];
function avatarFor(userId: string): string {
  let h = 0;
  for (let i = 0; i < userId.length; i += 1) h = (h * 31 + userId.charCodeAt(i)) >>> 0;
  return AVATARS[h % AVATARS.length];
}

interface PostCardProps {
  report: FeedReport;
  onPress?: () => void;
  /** Toggle "found useful". Absent while the reader cannot publish. */
  onUseful?: () => void;
}

export function PostCard({ report, onPress, onUseful }: PostCardProps) {
  const c = useColors();
  const s = useStrings();
  const styles = useStyles();

  const localize = useLocalizeTrail();
  const trail = report.trail ? localize(report.trail) : null;
  const diff = trail ? (difficultyColorFor(c)[trail.diff] ?? c.tmut) : c.tmut;
  const name = report.authorName ?? s.post.someone;
  // The trail names the place when there is one; otherwise the author's own answer,
  // seeded by reverse geocoding. One of the two is always present.
  const where = trail?.loc ?? report.place ?? '';
  const heading = trail?.name ?? report.place ?? '';

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={[styles.avatar, { backgroundColor: avatarFor(report.userId) }]}>
          <Text style={styles.avatarText}>{initialsOf(name)}</Text>
        </View>
        <View style={styles.who}>
          <Text style={styles.name} numberOfLines={1}>{name}</Text>
          <Text style={styles.meta} numberOfLines={1}>
            {[ago(report.createdAt, s), where].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <View style={styles.grow} />
        {report.safe ? (
          <View style={[styles.chip, styles.chipIcon, { backgroundColor: tint(c.success) }]}>
            <Icon name="shield" size={12} color={c.success} />
            <Text style={[styles.chipText, { color: c.success }]}>{s.post.safe}</Text>
          </View>
        ) : null}
      </View>

      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={report.title}>
        <LinearGradient
          colors={trail?.grad ?? FALLBACK_GRAD}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.photo}>
          {trail?.diff ? (
            <View style={[styles.chip, styles.chipOnPhoto, { backgroundColor: diff }]}>
              <Text style={[styles.chipText, styles.chipOnPhotoText]}>{s.choosing.diff[trail.diff] ?? trail.diff}</Text>
            </View>
          ) : null}
          {/* A line somebody can follow is worth more than a difficulty grade, so it
              gets the other corner and says so plainly. */}
          {report.hasRoute ? (
            <View style={[styles.chip, styles.chipRoute]}>
              <Icon name="compass" size={11} color="#FFFFFF" />
              <Text style={[styles.chipText, styles.chipOnPhotoText]}>{s.post.route}</Text>
            </View>
          ) : null}
          {trail?.peakM ? <Text style={styles.peak}>{trail.peakM.toLocaleString()}m</Text> : null}
        </LinearGradient>
      </Pressable>

      <Text style={styles.title}>{report.title}</Text>

      {heading ? (
        <View style={styles.loc}>
          <Icon name="pin" size={14} color={c.tsec} />
          <Text style={styles.locText} numberOfLines={1}>{heading}</Text>
        </View>
      ) : null}

      {report.body ? (
        <Text style={styles.body} numberOfLines={4}>{report.body}</Text>
      ) : null}

      {/* Only figures somebody actually produced. `distanceM` and `ascentM` exist on a
          recorded report and are null on a planned one, so the strip changes shape
          rather than padding itself out with the trail catalogue's numbers. */}
      {report.distanceM != null || report.movingMs != null || report.outMs != null ||
      report.checkIns > 0 ? (
        <View style={styles.stats}>
          {report.distanceM != null ? (
            <Stat value={formatDistance(report.distanceM)} label={s.post.distance} />
          ) : null}
          {report.ascentM != null ? (
            <Stat value={`↑${Math.round(report.ascentM).toLocaleString()}`} label={s.post.climbed} />
          ) : null}
          {report.movingMs != null ? (
            <Stat value={outFor(report.movingMs, s)} label={s.post.onTrail} />
          ) : report.outMs != null ? (
            <Stat value={outFor(report.outMs, s)} label={s.post.onTrail} />
          ) : null}
          {report.checkIns > 0 ? (
            <Stat value={String(report.checkIns)} label={s.post.checkIns} />
          ) : null}
        </View>
      ) : null}

      {report.headsUp ? (
        <View style={styles.headsUp}>
          <Icon name="alertTriangle" size={16} color={c.warning} />
          <Text style={styles.headsUpText}>
            <Text style={styles.headsUpLabel}>{s.post.headsUp} </Text>
            {report.headsUp}
          </Text>
        </View>
      ) : null}

      <View style={styles.divider} />

      <View style={styles.actions}>
        {/* A real toggle now, not a rendered number. Disabled rather than hidden when the
            reader has no account: the count is still worth seeing, and hiding the control
            would make the feature look absent rather than gated. */}
        <Pressable
          onPress={onUseful}
          disabled={!onUseful}
          accessibilityRole="button"
          accessibilityState={{ selected: report.markedUseful, disabled: !onUseful }}
          accessibilityLabel={report.markedUseful ? s.post.unmarkUseful : s.post.markUseful}
          hitSlop={10}
          style={styles.act}>
          <Icon name="check" size={16} color={report.markedUseful ? c.acc : c.tsec} />
          <Text style={[styles.actText, report.markedUseful && styles.actTextOn]}>
            {report.usefulCount > 0 ? `${report.usefulCount} ` : ''}
            {s.post.useful}
          </Text>
        </Pressable>
        <View style={styles.grow} />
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

  photo: { height: 190, borderRadius: 16, overflow: 'hidden', justifyContent: 'flex-end' },
  chip: { height: 22, paddingHorizontal: 8, borderRadius: 8, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  chipIcon: { flexDirection: 'row', gap: 4 },
  chipOnPhoto: { position: 'absolute', left: 12, bottom: 12 },
  chipRoute: {
    position: 'absolute', right: 12, top: 12, flexDirection: 'row', gap: 4,
    backgroundColor: 'rgba(11,13,12,0.72)',
  },
  // Solid difficulty fill on the photo: a 17% tint has no contrast guarantee over an
  // arbitrary image, so the chip carries its own background and white text.
  chipOnPhotoText: { color: '#FFFFFF' },
  chipText: { ...type.captionMedium },
  peak: {
    position: 'absolute', right: 12, bottom: 14, color: '#fff', ...type.captionMedium,
    textShadowColor: 'rgba(0,0,0,0.75)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 },
  },

  title: { ...type.bodySemibold, color: c.tprim },
  body: { ...type.body, color: c.tsec },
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
  // 44pt of row so the one control on the card is not a 16pt icon.
  actions: { flexDirection: 'row', alignItems: 'center', gap: 18, minHeight: 44 },
  act: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingRight: 8 },
  actText: { ...type.caption, color: c.tsec },
  actTextOn: { color: c.acc },
}));
