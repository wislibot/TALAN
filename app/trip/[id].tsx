/**
 * Trip detail — one saved plan, reached by tapping a row in the Trips tab.
 *
 * A plan is read-only here apart from two decisions: start it now, or drop it. Editing
 * goes back through the wizard rather than being duplicated as an inline form, so
 * there is exactly one place where a trip's fields are authored.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/Icon';
import { getTrailTrack } from '@/components/map';
import { RoutePreview } from '@/components/trip/RoutePreview';
import { useToast } from '@/components/ui/Toast';
import { useLocalizeTrail } from '@/hooks/use-localize-trail';
import { useStrings } from '@/i18n';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { openDirectionsTo, trailheadOf } from '@/lib/directions';
import { useTrip } from '@/state/TripContext';
import { difficultyColorFor, radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function TripDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();
  const toast = useToast();
  const { trips, startPlannedTrip, deleteTrip } = useTrip();
  const localize = useLocalizeTrail();

  const trip = trips.find((t) => t.id === id);

  // Deleting navigates away, but a render can still land here first.
  if (!trip) {
    return (
      <View style={[styles.screen, styles.missing, { paddingTop: insets.top + 80 }]}>
        <Icon name="info" size={34} color={c.tmut} />
        <Text style={styles.missingText}>{s.tripDetail.notFound}</Text>
        <Pressable onPress={() => router.replace('/trips')} accessibilityRole="button" style={styles.secondary}>
          <Text style={styles.secondaryText}>{s.tripDetail.back}</Text>
        </Pressable>
      </View>
    );
  }

  const trail = localize(trip.trail);
  const diff = difficultyColorFor(c)[trail.diff];
  const planned = trip.status === 'planned';

  const rows: { icon: IconName; label: string; value: string }[] = [
    {
      icon: 'pin',
      label: s.tripDetail.route,
      value: [trail.name, trail.nameZh, trail.loc].filter(Boolean).join(' · '),
    },
    {
      icon: 'calendar',
      label: s.tripDetail.dates,
      value:
        trip.returnDate && trip.returnDate !== trip.startDate
          ? `${trip.startDate} → ${trip.returnDate}`
          : trip.startDate,
    },
    { icon: 'comment', label: s.tripDetail.contact, value: trip.trustedContact || '—' },
    {
      icon: 'clock',
      label: s.tripDetail.grace,
      value: s.tripDetail.graceValue.replace('{n}', String(trip.graceHours)),
    },
  ];

  const onStart = () => {
    startPlannedTrip(trip.id);
    router.replace('/trips');
  };

  /**
   * Hand the drive to the phone's maps app.
   *
   * The trailhead is the route's first coordinate. Talan does not try to be a car
   * navigator — the part it is for starts where the road stops.
   */
  const onDirections = async () => {
    const track = trip.trail.trailId ? getTrailTrack(trip.trail.trailId) : null;
    const point = track ? trailheadOf(track.geojson.geometry) : null;
    if (!point) {
      toast(s.tripDetail.directionsNoPoint);
      return;
    }
    const [lng, lat] = point;
    if (!(await openDirectionsTo(lat, lng))) toast(s.tripDetail.directionsFailed);
  };

  const onDelete = () => {
    deleteTrip(trip.id);
    toast(s.tripDetail.deleted);
    router.replace('/trips');
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel={s.common.back} hitSlop={12}>
            <Icon name="back" size={22} color={c.tprim} />
          </Pressable>
          <View style={[styles.pill, { backgroundColor: planned ? tint(c.acc) : tint(c.tmut, 0.14) }]}>
            <Text style={[styles.pillText, { color: planned ? c.acc : c.tsec }]}>
              {planned ? s.tripDetail.planned : s.trips.completed}
            </Text>
          </View>
        </View>

        <Text style={styles.title}>{trip.tripName || trail.name}</Text>
        <View style={styles.diffRow}>
          <View style={[styles.diffDot, { backgroundColor: diff }]} />
          <Text style={styles.diffText}>
            {s.choosing.diff[trail.diff]}
            {trip.trail.diffEstimated ? ` (${s.choosing.diffEstimated})` : ''}
          </Text>
          {trip.trail.gainM ? <Text style={styles.diffText}>· ↑{trip.trail.gainM.toLocaleString()}m</Text> : null}
          {trip.trail.len && trip.trail.len !== '—' ? <Text style={styles.diffText}>· {trip.trail.len}</Text> : null}
        </View>

        {/* The row above is a chip's worth of nuance; this is where the full caveat
            fits. Someone reading a plan they are about to commit to is the right
            audience for it. */}
        {trip.trail.diffEstimated ? (
          <View style={styles.note}>
            <Icon name="info" size={15} color={c.tmut} />
            <Text style={styles.noteText}>{s.choosing.diffEstimatedNote}</Text>
          </View>
        ) : null}

        <RoutePreview trailId={trip.trail.trailId} />

        <View style={styles.card}>
          {rows.map((r, i) => (
            <View key={r.label} style={[styles.row, i > 0 && styles.rowBorder]}>
              <View style={styles.rowIcon}>
                <Icon name={r.icon} size={18} color={c.acc} />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowLabel}>{r.label}</Text>
                <Text style={styles.rowValue}>{r.value}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Above Start, and shown whatever the trip's status: getting there is the step
            before starting, and on a finished trip it is how you go back. */}
        <Pressable
          onPress={() => void onDirections()}
          accessibilityRole="button"
          accessibilityHint={s.tripDetail.directionsHint}
          style={styles.secondary}>
          <Icon name="compass" size={17} color={c.tprim} />
          <Text style={styles.secondaryText}>{s.tripDetail.directions}</Text>
        </Pressable>

        {planned ? (
          <>
            <Pressable onPress={onStart} accessibilityRole="button" style={styles.primary}>
              <Icon name="shield" size={19} color={c.accInk} />
              <Text style={styles.primaryText}>{s.tripDetail.startNow}</Text>
            </Pressable>
            <Pressable onPress={onDelete} accessibilityRole="button" style={styles.danger}>
              <Icon name="x" size={17} color={c.danger} />
              <Text style={styles.dangerText}>{s.tripDetail.delete}</Text>
            </Pressable>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  content: { paddingHorizontal: 16, gap: 12 },

  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  pill: { height: 26, paddingHorizontal: 12, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center' },
  pillText: { ...type.captionMedium },

  title: { ...type.title, color: c.tprim },
  diffRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -6, marginBottom: 2 },
  diffDot: { width: 7, height: 7, borderRadius: 4 },
  diffText: { ...type.label, color: c.tsec },

  note: {
    flexDirection: 'row', gap: 9, padding: 12, borderRadius: radius.md,
    backgroundColor: tint(c.tmut, 0.1),
  },
  noteText: { flex: 1, ...type.caption, lineHeight: 18, color: c.tsec },

  card: {
    backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
    borderRadius: radius.lg, overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  rowBorder: { borderTopWidth: 1, borderTopColor: c.line },
  rowIcon: {
    width: 36, height: 36, borderRadius: 11, backgroundColor: c.raised,
    borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center',
  },
  rowText: { flex: 1, gap: 2 },
  rowLabel: { ...type.overline, color: c.tmut },
  rowValue: { ...type.bodyMedium, color: c.tprim },

  primary: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9,
    minHeight: 54, borderRadius: radius.md, backgroundColor: c.acc, marginTop: 4,
  },
  primaryText: { ...type.heading, color: c.accInk },
  danger: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    minHeight: 48, borderRadius: radius.md, backgroundColor: tint(c.danger, 0.12),
  },
  dangerText: { ...type.label, color: c.danger },

  missing: { alignItems: 'center', paddingHorizontal: 40, gap: 12 },
  missingText: { ...type.body, color: c.tsec, textAlign: 'center' },
  secondary: {
    minHeight: 48, paddingHorizontal: 22, borderRadius: radius.md, justifyContent: 'center',
    borderWidth: 1, borderColor: c.line,
    // Row + gap so the directions button's icon sits beside its label rather than above
    // it. Harmless for the text-only uses of this style.
    flexDirection: 'row', alignItems: 'center', gap: 8,
  },
  secondaryText: { ...type.label, color: c.tprim },
}));
