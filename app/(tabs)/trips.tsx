/**
 * Trips — the home the trip lifecycle never had.
 *
 * While a trip is running this tab *is* the active-trip dashboard, which is what keeps
 * the tab bar on screen during a trip: previously the active screen was a standalone
 * Stack route, so starting a trip left the user stranded with no way back to the map or
 * anything else. Otherwise it lists what has been planned and what has been done,
 * split Upcoming / Past — the shape every trip-bearing app converges on.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { parseDate } from '@/components/trip/DatePickerSheet';
import { ActiveTripDashboard } from '@/components/trip/ActiveTripDashboard';
import { useStrings } from '@/i18n';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { useTrip, type SavedTrip } from '@/state/TripContext';
import { difficultyColorFor, radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

type Segment = 'upcoming' | 'past';

export default function TripsScreen() {
  const insets = useSafeAreaInsets();
  const s = useStrings();
  const styles = useStyles();
  const { activeTrip, trips } = useTrip();
  const [segment, setSegment] = useState<Segment>('upcoming');

  // A running trip takes over the tab entirely — it is the only thing that matters.
  if (activeTrip) return <ActiveTripDashboard />;

  const upcoming = trips.filter((t) => t.status === 'planned');
  const past = trips.filter((t) => t.status === 'completed');
  const shown = segment === 'upcoming' ? upcoming : past;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.title}>{s.trips.title}</Text>
        <Text style={styles.sub}>{s.trips.sub}</Text>

        <View style={styles.segment} accessibilityRole="radiogroup">
          {(['upcoming', 'past'] as const).map((seg) => {
            const active = segment === seg;
            const label = seg === 'upcoming' ? s.trips.upcoming : s.trips.past;
            const count = seg === 'upcoming' ? upcoming.length : past.length;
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

      {shown.length === 0 ? (
        <EmptyState segment={segment} />
      ) : (
        <ScrollView
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 96 }]}
          showsVerticalScrollIndicator={false}>
          {shown.map((trip) => (
            <TripRow key={trip.id} trip={trip} />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

function TripRow({ trip }: { trip: SavedTrip }) {
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();
  const diff = difficultyColorFor(c)[trip.trail.diff];
  const planned = trip.status === 'planned';
  const countdown = planned ? describeCountdown(trip.startDate, s) : null;

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/trip/[id]', params: { id: trip.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${trip.tripName || trip.trail.name}, ${trip.startDate}`}
      style={styles.row}>
      <View style={styles.rowHead}>
        <View style={styles.rowText}>
          <Text style={styles.rowTitle} numberOfLines={1}>{trip.tripName || trip.trail.name}</Text>
          <Text style={styles.rowSub} numberOfLines={1}>
            {[trip.trail.name, trip.trail.loc].filter(Boolean).join(' · ')}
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
        <Text style={styles.rowMetaText}>{trip.trail.diff}</Text>
      </View>
    </Pressable>
  );
}

function EmptyState({ segment }: { segment: Segment }) {
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();
  const upcoming = segment === 'upcoming';

  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Icon name={upcoming ? 'clipboard' : 'checkpoint'} size={30} color={c.acc} />
      </View>
      <Text style={styles.emptyTitle}>{upcoming ? s.trips.emptyTitle : s.trips.emptyPastTitle}</Text>
      <Text style={styles.emptyBody}>{upcoming ? s.trips.emptyBody : s.trips.emptyPastBody}</Text>
      {upcoming ? (
        <Pressable onPress={() => router.push('/choosing')} accessibilityRole="button" style={styles.cta}>
          <Icon name="plus" size={17} color={c.accInk} />
          <Text style={styles.ctaText}>{s.trips.plan}</Text>
        </Pressable>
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
}));
