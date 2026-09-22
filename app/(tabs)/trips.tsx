/**
 * Trips — the home the trip lifecycle never had.
 *
 * While a trip is running this tab *is* the active-trip dashboard, which is what keeps
 * the tab bar on screen during a trip: previously the active screen was a standalone
 * Stack route, so starting a trip left the user stranded with no way back to the map or
 * anything else. Otherwise it lists what has been planned and what has been done,
 * split Upcoming / Past — the shape every trip-bearing app converges on.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { formatDistance, formatDuration, formatSessionDate } from '@/components/record/RecordStats';
import { parseDate } from '@/components/trip/DatePickerSheet';
import { ActiveTripDashboard } from '@/components/trip/ActiveTripDashboard';
import { useLocalizeTrail } from '@/hooks/use-localize-trail';
import { useStrings } from '@/i18n';
import { getSavedSessions, type TrackSession } from '@/lib/tracking/db';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { useTrip, type SavedTrip } from '@/state/TripContext';
import { difficultyColorFor, radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

type Segment = 'upcoming' | 'past' | 'tracks';

const SEGMENTS: readonly Segment[] = ['upcoming', 'past', 'tracks'];

export default function TripsScreen() {
  const insets = useSafeAreaInsets();
  const s = useStrings();
  const styles = useStyles();
  const { activeTrip, trips } = useTrip();
  const [segment, setSegment] = useState<Segment>('upcoming');
  const [tracks, setTracks] = useState<TrackSession[]>([]);

  // Deep-link steering — Profile lists only the newest few tracks, and its "see all"
  // lands here as ?segment=tracks.
  //
  // The param is consumed, not merely read: it is wiped the moment it is applied, and
  // that wipe is the whole reconciliation. Seeding `useState` would fire on the first
  // mount only — a tab is never unmounted — so arriving from Profile while sitting on
  // Past would do nothing at all. Steering on the value alone overshoots the other way:
  // the param then outlives the arrival, so every later focus drags the user back to
  // Tracks after they have tapped Upcoming, and a second "see all" is a silent no-op
  // because 'tracks' → 'tracks' is not a change. Clearing it makes the param a one-shot
  // instruction — it steers on arrival, then stops existing.
  //
  // Above the early return because it has to be, like the focus effect below.
  const { segment: segmentParam } = useLocalSearchParams<{ segment?: string | string[] }>();
  useEffect(() => {
    // URL params arrive as string | string[] — a key repeated in the query gives the array.
    const raw = Array.isArray(segmentParam) ? segmentParam[0] : segmentParam;
    if (raw == null) return;
    // An unrecognised segment is the caller's mistake and the user should not pay for it
    // with a screen that lists nothing, so it degrades to the default rather than to a
    // segment that renders neither list.
    setSegment(SEGMENTS.find((seg) => seg === raw) ?? 'upcoming');
    // `undefined` drops the key: React Navigation merges params, so the next read finds
    // nothing and this effect's own re-run takes the early return above.
    router.setParams({ segment: undefined });
  }, [segmentParam]);

  // Re-read on focus, not on mount. Finishing a recording lands on the track's own
  // screen and the user comes back here expecting to find it; this tab is never
  // unmounted, so a mount-only effect would keep showing the list from app launch.
  //
  // Declared above the early return because it has to be: hooks cannot sit behind a
  // conditional, and `activeTrip` swaps this whole screen out.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void getSavedSessions()
        .then((rows) => {
          if (alive) setTracks(rows);
        })
        // Tracks are a secondary list. A database that will not open should not take
        // the trip list down with it.
        .catch(() => {});
      return () => {
        alive = false;
      };
    }, []),
  );

  // A running trip takes over the tab entirely — it is the only thing that matters.
  if (activeTrip) return <ActiveTripDashboard />;

  const upcoming = trips.filter((t) => t.status === 'planned');
  const past = trips.filter((t) => t.status === 'completed');
  const shown = segment === 'upcoming' ? upcoming : past;
  const counts: Record<Segment, number> = {
    upcoming: upcoming.length,
    past: past.length,
    tracks: tracks.length,
  };
  const empty = segment === 'tracks' ? tracks.length === 0 : shown.length === 0;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.title}>{s.trips.title}</Text>
        <Text style={styles.sub}>{s.trips.sub}</Text>

        <View style={styles.segment} accessibilityRole="radiogroup">
          {SEGMENTS.map((seg) => {
            const active = segment === seg;
            const label =
              seg === 'upcoming' ? s.trips.upcoming : seg === 'past' ? s.trips.past : s.track.tab;
            const count = counts[seg];
            return (
              <Pressable
                key={seg}
                onPress={() => setSegment(seg)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${label}, ${count}`}
                style={[styles.segBtn, active && styles.segBtnActive]}>
                <Text style={[styles.segText, active && styles.segTextActive]}>
                  {label}{count > 0 ? ` · ${count}` : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Recording lives here rather than in the tab bar, and that is a decision the
          codebase already made once: ActiveTripDashboard was moved into this tab
          because a live-tracking screen as a standalone route stranded people with no
          tab bar and no back stack (see its header). Trips is where "what is
          happening now" belongs, and a recording is exactly that. */}
      <RecordEntry />

      {empty ? (
        <EmptyState segment={segment} />
      ) : (
        <ScrollView
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 96 }]}
          showsVerticalScrollIndicator={false}>
          {segment === 'tracks'
            ? tracks.map((track) => <TrackRow key={track.id} track={track} />)
            : shown.map((trip) => <TripRow key={trip.id} trip={trip} />)}
        </ScrollView>
      )}
    </View>
  );
}

function TripRow({ trip }: { trip: SavedTrip }) {
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();
  const trail = useLocalizeTrail()(trip.trail);
  const diff = difficultyColorFor(c)[trail.diff];
  const planned = trip.status === 'planned';
  const countdown = planned ? describeCountdown(trip.startDate, s) : null;

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/trip/[id]', params: { id: trip.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${trip.tripName || trail.name}, ${trip.startDate}`}
      style={styles.row}>
      <View style={styles.rowHead}>
        <View style={styles.rowText}>
          <Text style={styles.rowTitle} numberOfLines={1}>{trip.tripName || trail.name}</Text>
          <Text style={styles.rowSub} numberOfLines={1}>
            {[trail.name, trail.loc].filter(Boolean).join(' · ')}
          </Text>
        </View>
        {countdown ? (
          <View style={[styles.pill, { backgroundColor: tint(c.acc) }]}>
            <Text style={[styles.pillText, { color: c.acc }]}>{countdown}</Text>
          </View>
        ) : (
          <View style={[styles.pill, { backgroundColor: tint(c.tmut, 0.14) }]}>
            <Text style={[styles.pillText, { color: c.tsec }]}>{s.trips.completed}</Text>
          </View>
        )}
      </View>

      <View style={styles.rowMeta}>
        <Icon name="calendar" size={14} color={c.tmut} />
        <Text style={styles.rowMetaText}>
          {trip.startDate}
          {trip.returnDate && trip.returnDate !== trip.startDate ? ` → ${trip.returnDate}` : ''}
        </Text>
        <View style={[styles.diffDot, { backgroundColor: diff }]} />
        <Text style={styles.rowMetaText}>{s.choosing.diff[trail.diff]}</Text>
      </View>
    </Pressable>
  );
}

/**
 * One recorded track.
 *
 * A different shape from `TripRow` on purpose, and not a `SavedTrip` in disguise. The
 * two stores are disjoint: `SavedTrip.trail` is required and every consumer dereferences
 * it unguarded, and the Supabase table has `trail jsonb not null` plus a status check
 * that `'saved'` would violate. Synthesising a `Trail` to reuse the row would mean
 * inventing a difficulty grade and a length for a walk nobody planned, then pushing
 * those fabrications to the server.
 *
 * So this row shows only what was measured: when, how far, how long, how much climbing.
 */
function TrackRow({ track }: { track: TrackSession }) {
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();
  const elapsedMs =
    track.ended_at != null ? Math.max(0, track.ended_at - track.started_at) : track.moving_ms;

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/track/[id]', params: { id: track.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${track.name || s.track.unnamed}, ${formatDistance(track.distance_m)}`}
      style={styles.row}>
      <View style={styles.rowHead}>
        <View style={styles.rowText}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {track.name || formatSessionDate(track.started_at)}
          </Text>
          <Text style={styles.rowSub} numberOfLines={1}>
            {track.name ? formatSessionDate(track.started_at) : s.track.unnamed}
          </Text>
        </View>
        {/* Distance is the headline, as it is on the recording sheet — the two views of
            one track should lead with the same number. */}
        <View style={[styles.pill, { backgroundColor: tint(c.acc) }]}>
          <Text style={[styles.pillText, { color: c.acc }]}>
            {formatDistance(track.distance_m)}
          </Text>
        </View>
      </View>

      <View style={styles.rowMeta}>
        <Icon name="clock" size={14} color={c.tmut} />
        <Text style={styles.rowMetaText}>{formatDuration(elapsedMs)}</Text>
        <Text style={styles.rowMetaText}>· ↑{Math.round(track.ascent_m)} m</Text>
      </View>
    </Pressable>
  );
}

/**
 * The way into recording, above the list so it is reachable whatever is in it.
 *
 * Not a tab: the bar is already at five items and its own comment records that the
 * labels are near their limit at that width, so a sixth would clip — worse in
 * Chinese. Not a Home FAB either: that slot is taken by Plan.
 */
function RecordEntry() {
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();
  return (
    <Pressable
      onPress={() => router.push('/freeroam')}
      accessibilityRole="button"
      accessibilityLabel={`${s.record.entryTitle}. ${s.record.entryBody}`}
      style={styles.recordCard}>
      <View style={styles.recordIcon}>
        <View style={styles.recordDot} />
      </View>
      <View style={styles.recordText}>
        <Text style={styles.recordTitle}>{s.record.entryTitle}</Text>
        <Text style={styles.recordBody}>{s.record.entryBody}</Text>
      </View>
      <Icon name="chevronRight" size={16} color={c.tmut} />
    </Pressable>
  );
}

function EmptyState({ segment }: { segment: Segment }) {
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();
  const upcoming = segment === 'upcoming';
  const copy =
    segment === 'upcoming'
      ? { title: s.trips.emptyTitle, body: s.trips.emptyBody }
      : segment === 'past'
        ? { title: s.trips.emptyPastTitle, body: s.trips.emptyPastBody }
        : { title: s.track.listEmptyTitle, body: s.track.listEmptyBody };

  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Icon
          name={upcoming ? 'clipboard' : segment === 'past' ? 'checkpoint' : 'pin'}
          size={30}
          color={c.acc}
        />
      </View>
      <Text style={styles.emptyTitle}>{copy.title}</Text>
      <Text style={styles.emptyBody}>{copy.body}</Text>
      {/* An empty Tracks list has one obvious next step, and it is not planning a trip. */}
      {segment === 'tracks' ? (
        <Pressable
          onPress={() => router.push('/freeroam')}
          accessibilityRole="button"
          style={styles.cta}>
          <View style={styles.ctaDot} />
          <Text style={styles.ctaText}>{s.record.entryTitle}</Text>
        </Pressable>
      ) : null}
      {upcoming ? (
        <>
          <Pressable onPress={() => router.push('/choosing')} accessibilityRole="button" style={styles.cta}>
            <Icon name="plus" size={17} color={c.accInk} />
            <Text style={styles.ctaText}>{s.trips.plan}</Text>
          </Pressable>
          {/* Planning is not the only way out of an empty list. */}
          <Text style={styles.emptyOr}>{s.common.or}</Text>
          <Pressable
            onPress={() => router.push('/freeroam')}
            accessibilityRole="button"
            style={styles.ctaGhost}>
            <Text style={styles.ctaGhostText}>{s.record.entryTitle}</Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

/** "today" / "tomorrow" / "in N days" — the Delta-style at-a-glance countdown. */
function describeCountdown(startDate: string, s: ReturnType<typeof useStrings>): string | null {
  const start = parseDate(startDate);
  if (!start) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((start.getTime() - today.getTime()) / 86_400_000);
  if (days <= 0) return s.trips.today;
  if (days === 1) return s.trips.tomorrow;
  return s.trips.inDays.replace('{n}', String(days));
}

const useStyles = makeStyles((c) => ({
  recordCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginHorizontal: 20,
    marginBottom: 14,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.line,
  },
  recordIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tint(c.danger, 0.14),
  },
  // A filled dot, because that is what "record" looks like everywhere.
  recordDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: c.danger },
  recordText: { flex: 1, gap: 2 },
  recordTitle: { ...type.bodySemibold, color: c.tprim },
  recordBody: { ...type.caption, color: c.tsec },

  emptyOr: { ...type.caption, color: c.tmut, marginTop: 10 },
  ctaGhost: {
    marginTop: 8,
    height: 44,
    paddingHorizontal: 20,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.card,
  },
  ctaGhostText: { ...type.labelSemibold, color: c.tprim },

  screen: { flex: 1, backgroundColor: c.bg },
  header: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14, gap: 4 },
  title: { ...type.display, color: c.tprim },
  sub: { ...type.label, color: c.tsec },

  // Same segmented idiom as the trail-list density toggle, so the two read as one system.
  segment: {
    flexDirection: 'row', alignItems: 'center', marginTop: 12, padding: 3,
    borderRadius: radius.round, backgroundColor: c.raised, borderWidth: 1, borderColor: c.line,
  },
  segBtn: { flex: 1, minHeight: 36, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center' },
  segBtnActive: { backgroundColor: c.acc },
  segText: { ...type.label, color: c.tsec },
  segTextActive: { color: c.accInk },

  list: { paddingHorizontal: 16, gap: 10 },
  row: {
    backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
    borderRadius: radius.lg, padding: 14, gap: 10,
  },
  rowHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { ...type.bodySemibold, color: c.tprim },
  rowSub: { ...type.caption, color: c.tmut },
  pill: { height: 24, paddingHorizontal: 10, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center' },
  pillText: { ...type.captionMedium },

  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  rowMetaText: { ...type.caption, color: c.tsec },
  diffDot: { width: 6, height: 6, borderRadius: 3, marginLeft: 4 },

  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, paddingBottom: 90, gap: 10 },
  emptyIcon: {
    width: 72, height: 72, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center',
    backgroundColor: c.card, borderWidth: 1, borderColor: c.line, marginBottom: 6,
  },
  emptyTitle: { ...type.heading, color: c.tprim },
  emptyBody: { ...type.body, color: c.tsec, textAlign: 'center' },
  cta: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    marginTop: 10, minHeight: 48, paddingHorizontal: 22, borderRadius: radius.md, backgroundColor: c.acc,
  },
  ctaText: { ...type.bodySemibold, color: c.accInk },
  // The record dot, so the Tracks empty state offers the same affordance as the card.
  ctaDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: c.accInk },
}));
