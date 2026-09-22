/**
 * Profile — what this person has actually walked.
 *
 * Until now this tab was six settings under a "Coming soon" badge: it was labelled a
 * profile and contained no profile. Those settings moved wholesale to `app/settings.tsx`,
 * behind the gear in the corner, which is where every comparable app puts them —
 * Strava's "You", Peloton, AllTrails all lead with the record and file the preferences.
 *
 * Everything on this screen is measured rather than declared. Distance, climbing and
 * moving time are summed from recorded tracks; safe returns are counted from trips that
 * were started and closed out. There are no goals and no streaks here, and that is a
 * deliberate omission rather than a gap: a streak is a reason to go out in bad weather,
 * and this is a safety app. It will tell you what you did. It will never imply you are
 * behind.
 *
 * Every figure is local. `getTrackTotals` reads the on-device SQLite database and
 * `useTrip` reads local storage, so this screen is identical with the radio off — which
 * is the state it will most often be opened in.
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ElevationSpark } from '@/components/ElevationSpark';
import { Icon } from '@/components/Icon';
import { formatDistance, formatSessionDate } from '@/components/record/RecordStats';
import { trailByFeedId } from '@/data/trails';
import { useLocalizeTrail } from '@/hooks/use-localize-trail';
import { useStrings } from '@/i18n';
import { BADGES, badgeProgress } from '@/lib/badges';
import { getAuthState, isSupabaseConfigured } from '@/lib/supabase';
import { getSavedSessions, getTrackTotals, type TrackSession, type TrackTotals } from '@/lib/tracking/db';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { useTrip } from '@/state/TripContext';
import { radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

/**
 * How many recent tracks the profile shows before handing off.
 *
 * Three, because this is a summary and the full list already exists one tab over. Two
 * copies of the same scrolling list is how a Profile tab becomes a worse Trips tab.
 */
const RECENT_COUNT = 3;

/** How many bookmarks fit before the row becomes its own screen's problem. */
const SAVED_PREVIEW = 4;

const SPARK_W = 260;
const SPARK_H = 44;

/**
 * `4h 32m`, and `32m` under the hour — in whichever language is loaded.
 *
 * Not `formatDuration` from RecordStats: that renders `h:mm:ss`, which is right for a
 * clock ticking on the record screen and wrong for a lifetime total, where it produces
 * things like `250:03:11`. Seconds are noise once the number covers a year.
 *
 * The patterns come from i18n rather than being assembled here. Building them inline
 * put English unit letters in the Chinese build, and put `m` for minutes directly
 * beside `m` for metres in the same stat row.
 */
function formatSpan(ms: number, s: ReturnType<typeof useStrings>): string {
  const mins = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0
    ? s.profile.spanHm.replace('{h}', h.toLocaleString()).replace('{m}', String(m))
    : s.profile.spanM.replace('{m}', String(m));
}

/** `1,204 m`, with the thousands separator a four-digit climb needs. */
function formatAscent(metres: number): string {
  return `${Math.round(metres).toLocaleString()} m`;
}

export default function ProfileScreen() {
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { trips, savedTrailIds } = useTrip();

  const [totals, setTotals] = useState<TrackTotals | null>(null);
  const [recent, setRecent] = useState<TrackSession[]>([]);
  // Null until the first read resolves. Rendering the upgrade card off a default of
  // "anonymous" would flash it at somebody who has already signed in, every time they
  // opened the tab — so nothing about the account is claimed until it is known.
  const [auth, setAuth] = useState<Awaited<ReturnType<typeof getAuthState>> | null>(null);

  // Re-read on focus rather than on mount. A tab screen is never unmounted, so a
  // mount-only effect would still be showing the totals from app launch after a walk
  // recorded in between — the one moment this screen is most likely to be opened.
  // Swallowed on failure for the reason the Trips tab gives: a database that will not
  // open must not take the screen down with it.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void Promise.all([getTrackTotals(), getSavedSessions(RECENT_COUNT)])
        .then(([t, rows]) => {
          if (!alive) return;
          setTotals(t);
          setRecent(rows);
        })
        .catch(() => {});
      // Separate from the pair above: this one reads local session storage rather than
      // the track database, and a failure in either must not blank the other.
      void getAuthState()
        .then((a) => {
          if (alive) setAuth(a);
        })
        .catch(() => {});
      return () => {
        alive = false;
      };
    }, []),
  );

  const safeReturns = trips.filter((t) => t.status === 'completed').length;
  const badge = badgeProgress(safeReturns);
  // The highest rung already reached. `prevAt` is that rung by definition — it is the
  // last badge whose threshold this count meets — so it covers both the exact-landing
  // case and every count in between, and `earned` would be a narrower duplicate of it.
  const currentBadge = BADGES.find((b) => b.at === badge.prevAt);

  // Bookmarks are stored as feed ids and resolved against the bundled catalogue, so an
  // id that has left the feed drops out rather than rendering an empty row.
  const localize = useLocalizeTrail();
  const saved = savedTrailIds
    .map(trailByFeedId)
    .filter((t): t is NonNullable<typeof t> => t != null)
    .map(localize);

  const walked = (totals?.lifetime.count ?? 0) > 0;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 120 },
      ]}
      showsVerticalScrollIndicator={false}>
      {/* ── identity, and the way to everything that used to be here ───────── */}
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Icon name="user" size={26} color={c.acc} />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.name} numberOfLines={1}>
            {auth?.email ?? s.profile.guest}
          </Text>
          {/* The greeting is for the account with nothing to name it. Once there is an
              address it is the identity line, and a second line under it would just be
              decoration. */}
          {auth?.email ? null : (
            <Text style={styles.sub} numberOfLines={1}>
              {s.profile.sinceUnknown}
            </Text>
          )}
        </View>
        <Pressable
          onPress={() => router.push('/settings')}
          accessibilityRole="button"
          accessibilityLabel={s.settings.open}
          hitSlop={12}
          style={styles.gear}>
          <Icon name="settings" size={20} color={c.tsec} />
        </Pressable>
      </View>

      {/* ── the upgrade offer, and only while it is one ─────────────────────
          Rendered only once `auth` has actually resolved and says anonymous, so it
          never flashes at somebody who has already signed in. It is a card, not a
          banner or a gate: the whole app works without it, and this screen is the one
          place where its value — keeping this record when the phone changes — is
          visible on the same screen as the record itself. */}
      {isSupabaseConfigured && auth?.isAnonymous ? (
        <Pressable
          onPress={() => router.push('/account')}
          accessibilityRole="button"
          accessibilityLabel={`${s.account.anonTitle}. ${s.account.anonCta}`}
          style={styles.savedRow}>
          <Icon name="userPlus" size={18} color={c.acc} />
          <View style={styles.savedText}>
            <Text style={styles.savedName} numberOfLines={1}>
              {s.account.anonTitle}
            </Text>
            <Text style={styles.savedSub} numberOfLines={1}>
              {s.account.anonCta}
            </Text>
          </View>
          <Icon name="chevronRight" size={15} color={c.tmut} />
        </Pressable>
      ) : null}

      {/* ── this year, with the shape of it ────────────────────────────────── */}
      {walked && totals ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>{s.profile.thisYear}</Text>
          <View style={styles.statRow}>
            <Stat label={s.profile.statDistance} value={formatDistance(totals.year.distanceM)} />
            <Stat label={s.profile.statTime} value={formatSpan(totals.year.movingMs, s)} />
            <Stat label={s.profile.statAscent} value={formatAscent(totals.year.ascentM)} />
          </View>
          <MonthlySpark monthly={totals.monthly} />
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.emptyTitle}>{s.profile.emptyTitle}</Text>
          <Text style={styles.emptyBody}>{s.profile.emptyBody}</Text>
          <Pressable
            onPress={() => router.push('/freeroam')}
            accessibilityRole="button"
            style={styles.cta}>
            <View style={styles.ctaDot} />
            <Text style={styles.ctaText}>{s.record.entryTitle}</Text>
          </Pressable>
        </View>
      )}

      {/* ── recent activity: a summary, not a second copy of the Tracks list ─ */}
      {recent.length > 0 ? (
        <View style={styles.section}>
          <SectionHead
            title={s.profile.recent}
            action={s.profile.seeAll}
            onPress={() =>
              router.push({ pathname: '/(tabs)/trips', params: { segment: 'tracks' } })
            }
          />
          {recent.map((track) => (
            <RecentRow key={track.id} track={track} />
          ))}
        </View>
      ) : null}

      {/* ── saved trails ───────────────────────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHead
          title={s.profile.saved}
          action={saved.length > SAVED_PREVIEW ? s.profile.seeAll : undefined}
          onPress={() => router.push('/choosing')}
        />
        {saved.length === 0 ? (
          <Text style={styles.hint}>{s.profile.emptySaved}</Text>
        ) : (
          saved.slice(0, SAVED_PREVIEW).map((trail) => (
            <Pressable
              key={trail.trailId}
              onPress={() => router.push('/choosing')}
              accessibilityRole="button"
              accessibilityLabel={`${trail.name}, ${trail.loc}`}
              style={styles.savedRow}>
              <Icon name="bookmark" size={15} color={c.acc} />
              <View style={styles.savedText}>
                <Text style={styles.savedName} numberOfLines={1}>
                  {trail.name}
                </Text>
                <Text style={styles.savedSub} numberOfLines={1}>
                  {[trail.loc, trail.len].filter((v) => v && v !== '—').join(' · ')}
                </Text>
              </View>
              <Icon name="chevronRight" size={15} color={c.tmut} />
            </Pressable>
          ))
        )}
      </View>

      {/* ── the long view ──────────────────────────────────────────────────── */}
      {walked && totals ? (
        <>
          <View style={styles.section}>
            <SectionHead title={s.profile.lifetime} />
            <View style={styles.card}>
              <View style={styles.statRow}>
                <Stat
                  label={s.profile.statDistance}
                  value={formatDistance(totals.lifetime.distanceM)}
                />
                <Stat
                  label={s.profile.statTime}
                  value={formatSpan(totals.lifetime.movingMs, s)}
                />
              </View>
              <View style={styles.statRow}>
                <Stat
                  label={s.profile.statAscent}
                  value={formatAscent(totals.lifetime.ascentM)}
                />
                <Stat label={s.profile.statTracks} value={String(totals.lifetime.count)} />
              </View>
            </View>
          </View>

          <View style={styles.section}>
            <SectionHead title={s.profile.records} />
            <View style={styles.card}>
              <View style={styles.statRow}>
                <Stat
                  label={s.profile.recordLongest}
                  value={formatDistance(totals.records.longestDistanceM)}
                />
                <Stat
                  label={s.profile.recordClimb}
                  value={formatAscent(totals.records.biggestAscentM)}
                />
                <Stat
                  label={s.profile.recordDuration}
                  value={formatSpan(totals.records.longestDurationMs, s)}
                />
              </View>
            </View>
          </View>
        </>
      ) : null}

      {/* ── safe returns ───────────────────────────────────────────────────────
          The one figure here that is not about distance, and the one this app
          actually exists for. Same maths as the trip-completion screen, from the
          same module, so the two can never quote different numbers. */}
      <View style={styles.section}>
        <SectionHead title={s.profile.safety} />
        <View style={styles.card}>
          <View style={styles.safetyHead}>
            <View style={styles.safetyText}>
              <Text style={styles.safetyCount}>{safeReturns}</Text>
              <Text style={styles.cardLabel}>{s.profile.safeReturns}</Text>
            </View>
            {currentBadge ? (
              <View style={styles.badge}>
                <Icon name="shield" size={14} color={c.acc} />
                <Text style={styles.badgeText}>{s.badges[currentBadge.id]}</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.hint}>{s.profile.safeReturnsBody}</Text>
          <View style={styles.bar}>
            <View style={[styles.barFill, { width: `${Math.round(badge.progress * 100)}%` }]} />
          </View>
          <Text style={styles.hint}>
            {badge.next
              ? s.profile.nextBadge
                  .replace('{n}', String(badge.toNext))
                  .replace('{badge}', s.badges[badge.next.id])
              : s.profile.badgeMax}
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

function SectionHead({
  title,
  action,
  onPress,
}: {
  title: string;
  action?: string;
  onPress?: () => void;
}) {
  const s = useStrings();
  const styles = useStyles();
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionLabel}>{title}</Text>
      {action && onPress ? (
        // The label names its section: two of these render on one screen, and "See all"
        // twice tells a screen-reader user nothing about which list they are opening.
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={s.profile.seeAllOf.replace('{section}', title)}
          hitSlop={10}
          style={styles.sectionActionHit}>
          <Text style={styles.sectionAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** One figure and its name. Grouped so the row can never drift out of alignment. */
function Stat({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/**
 * Twelve months of distance as one line.
 *
 * `ElevationSpark` takes a normalised 0..1 series, which is exactly this once the year
 * is divided by its own best month — so the shape is comparable within a year and
 * deliberately not between years. Hidden from screen readers, like the elevation
 * profiles it borrows: the numbers above it already say everything this shows.
 *
 * Drawn only once something has been recorded in two different months. A single bar
 * normalises to a flat line at 1.0, which reads as "you walked the same amount all
 * year" rather than "there is one month of data".
 */
function MonthlySpark({ monthly }: { monthly: number[] }) {
  const c = useColors();
  const s = useStrings();
  const styles = useStyles();

  const peak = Math.max(...monthly);
  const months = monthly.filter((v) => v > 0).length;
  if (peak <= 0 || months < 2) return null;

  return (
    <View style={styles.sparkWrap}>
      <ElevationSpark
        profile={monthly.map((v) => v / peak)}
        width={SPARK_W}
        height={SPARK_H}
        color={c.acc}
        fill={tint(c.acc, 0.16)}
        strokeWidth={2}
      />
      <Text style={styles.sparkLabel}>{s.profile.monthlySpark}</Text>
    </View>
  );
}

/**
 * One recent track.
 *
 * Deliberately leaner than the Trips tab's `TrackRow`: this is a glance on the way to
 * the full list, so it shows when and how far and nothing else.
 */
function RecentRow({ track }: { track: TrackSession }) {
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/track/[id]', params: { id: track.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${track.name || s.track.unnamed}, ${formatDistance(track.distance_m)}`}
      style={styles.savedRow}>
      <View style={styles.trackDot} />
      <View style={styles.savedText}>
        <Text style={styles.savedName} numberOfLines={1}>
          {track.name || formatSessionDate(track.started_at)}
        </Text>
        <Text style={styles.savedSub} numberOfLines={1}>
          {track.name ? formatSessionDate(track.started_at) : s.track.unnamed}
        </Text>
      </View>
      <Text style={styles.trackDist}>{formatDistance(track.distance_m)}</Text>
      <Icon name="chevronRight" size={15} color={c.tmut} />
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  content: { paddingHorizontal: 16, gap: 22 },

  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tint(c.acc, 0.14),
  },
  headerText: { flex: 1, gap: 2 },
  name: { ...type.title, color: c.tprim },
  sub: { ...type.caption, color: c.tmut },
  // 44pt so the gear clears the touch-target floor without a 44pt visual circle.
  gear: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.line,
  },

  section: { gap: 10 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    // Negative margin so the taller touch target does not add 26pt of air above every
    // list on the screen. The box still receives the touch; it just stops pushing.
    marginBottom: -13,
    marginTop: -13,
  },
  sectionLabel: { ...type.overline, color: c.tmut, marginLeft: 2 },
  // 48pt of target around a 18pt line of text — the label stays where the eye expects
  // it, the box the thumb has to find does not.
  sectionActionHit: { minHeight: 48, justifyContent: 'center', paddingLeft: 16 },
  sectionAction: { ...type.labelSemibold, color: c.acc },

  card: {
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: radius.lg,
    padding: 16,
    gap: 14,
  },
  cardLabel: { ...type.overline, color: c.tmut },

  statRow: { flexDirection: 'row', gap: 12 },
  stat: { flex: 1, gap: 3 },
  statValue: { ...type.title, color: c.tprim },
  statLabel: { ...type.caption, color: c.tmut },

  sparkWrap: { gap: 6 },
  sparkLabel: { ...type.caption, color: c.tmut },

  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.line,
  },
  savedText: { flex: 1, gap: 2 },
  savedName: { ...type.bodySemibold, color: c.tprim },
  savedSub: { ...type.caption, color: c.tmut },

  trackDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.acc },
  trackDist: { ...type.labelSemibold, color: c.tsec },

  safetyHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  safetyText: { gap: 2 },
  safetyCount: { ...type.display, color: c.tprim },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 30,
    borderRadius: radius.round,
    backgroundColor: tint(c.acc, 0.14),
  },
  badgeText: { ...type.captionMedium, color: c.acc },

  bar: { height: 6, borderRadius: 3, backgroundColor: c.raised, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3, backgroundColor: c.acc },

  hint: { ...type.caption, lineHeight: 17, color: c.tmut, marginLeft: 2 },

  emptyTitle: { ...type.heading, color: c.tprim },
  emptyBody: { ...type.body, color: c.tsec },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 2,
    minHeight: 48,
    paddingHorizontal: 22,
    borderRadius: radius.md,
    backgroundColor: c.acc,
  },
  ctaText: { ...type.bodySemibold, color: c.accInk },
  ctaDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: c.accInk },
}));
