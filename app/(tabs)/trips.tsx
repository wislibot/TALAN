/**
 * Trips — the home the trip lifecycle never had.
 *
 * While a trip is running this tab *is* the active-trip dashboard, which is what keeps
 * the tab bar on screen during a trip: previously the active screen was a standalone
 * Stack route, so starting a trip left the user stranded with no way back to the map or
 * anything else. Otherwise it lists what has been planned.
 */
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { ActiveTripDashboard } from '@/components/trip/ActiveTripDashboard';
import { useStrings } from '@/i18n';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { useTrip } from '@/state/TripContext';
import { radius } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function TripsScreen() {
  const insets = useSafeAreaInsets();
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();
  const { started, trail } = useTrip();

  if (started && trail) return <ActiveTripDashboard />;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.title}>{s.trips.title}</Text>
        <Text style={styles.sub}>{s.trips.sub}</Text>
      </View>

      {/* An empty list is a dead end; give it the action it is missing. */}
      <View style={styles.empty}>
        <View style={styles.emptyIcon}>
          <Icon name="clipboard" size={30} color={c.acc} />
        </View>
        <Text style={styles.emptyTitle}>{s.trips.emptyTitle}</Text>
        <Text style={styles.emptyBody}>{s.trips.emptyBody}</Text>
        <Pressable
          onPress={() => router.push('/choosing')}
          accessibilityRole="button"
          style={styles.cta}>
          <Icon name="plus" size={17} color={c.accInk} />
          <Text style={styles.ctaText}>{s.trips.plan}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  header: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14, gap: 4 },
  title: { ...type.display, color: c.tprim },
  sub: { ...type.label, color: c.tsec },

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
