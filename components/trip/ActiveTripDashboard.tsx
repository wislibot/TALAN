/**
 * ActiveTripDashboard — the screen the whole product exists for.
 *
 * What it owes the user, in priority order: how long until my contact is alerted, one
 * unmissable way to reset that clock, where I am — both on a map and as numbers I can
 * read aloud — and a way to call for help.
 *
 * It lives in components/ rather than as its own route because it is rendered *inside*
 * the Trips tab. As a standalone Stack screen it had no tab bar and no back stack, so
 * starting a trip stranded the user on one screen with no way back to the rest of the
 * app — exactly when they most need the map.
 *
 * (This replaced a "Camping 101" completion gate that blocked starting a trip behind a
 * course, with a 2.5s press-and-hold to assert you already knew the material. That
 * punished experienced hikers, pressured beginners, and left the check-in loop with no
 * screen at all. The course now lives in the Learn tab, where it is chosen.)
 */
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { parseDate } from '@/components/trip/DatePickerSheet';
import { FullscreenMap } from '@/components/trip/FullscreenMap';
import { HoldButton } from '@/components/trip/HoldButton';
import { useUserLocation } from '@/components/map';
import { RoutePreview } from '@/components/trip/RoutePreview';
import { useToast } from '@/components/ui/Toast';
import { useLocalizeTrail } from '@/hooks/use-localize-trail';
import { useStrings } from '@/i18n';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { useTrip } from '@/state/TripContext';
import { radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

/**
 * Shown only when there is no real fix — permission denied, or none yet. It is
 * labelled as unavailable rather than dressed up as a reading, because a coordinate
 * you might read to a rescue dispatcher must never be a placeholder in disguise.
 */
const NO_FIX = { lat: 24.0612, lon: 121.2698 };

/** Amount a single "extend" adds, in hours. */
const EXTEND_HOURS = 2;

export function ActiveTripDashboard() {
  const insets = useSafeAreaInsets();
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();
  const toast = useToast();
  // Reads the *saved* trip, not the wizard draft, so planning a new trip while one is
  // running cannot move a live deadline.
  const { activeTrip, checkIn, extendDeadline, finishTrip } = useTrip();
  const localize = useLocalizeTrail();
  const [mapOpen, setMapOpen] = useState(false);
  const { position, accuracyMeters, altitudeMeters, permission, failure } = useUserLocation();

  // One tick a second keeps the countdown honest without a timer per element.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const deadline = activeTrip ? deadlineFrom(activeTrip.returnDate, activeTrip.extraHours) : null;
  const remainingMs = deadline ? deadline.getTime() - now : null;
  const overdue = remainingMs !== null && remainingMs <= 0;

  // Amber inside two hours, red inside thirty minutes: the colour should change while
  // there is still time to act on it.
  const urgency =
    remainingMs === null ? 'none'
    : remainingMs <= 0 ? 'overdue'
    : remainingMs < 30 * 60_000 ? 'critical'
    : remainingMs < 2 * 60 * 60_000 ? 'soon'
    : 'ok';

  const clockColor =
    urgency === 'overdue' || urgency === 'critical' ? c.danger
    : urgency === 'soon' ? c.warning
    : c.tprim;

  const onCheckIn = () => {
    // The fix rides along when there is one and is simply absent when there is not.
    // Never gate this button on GPS: the press is the signal that keeps the switch
    // from firing, and under canopy or in a gully there is routinely no fix at the
    // moment someone stops to report in.
    checkIn(
      position
        ? { lng: position[0], lat: position[1], accuracyM: accuracyMeters, altitudeM: altitudeMeters }
        : undefined
    );
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    toast(s.active.checkedIn);
  };

  const onExtend = () => {
    extendDeadline(EXTEND_HOURS);
    toast(s.active.extendedBy);
  };

  const onEndTrip = () => {
    // Grab the id before finishing — once it completes there is no active trip to read.
    const endedId = activeTrip?.id;
    finishTrip();
    if (endedId) router.replace({ pathname: '/trip/complete', params: { id: endedId } });
  };

  // position is [lng, lat] — MapLibre/GeoJSON order, not lat/lng.
  const hasFix = position != null;
  // A fix that is not merely late but blocked: worth colouring, not just wording.
  const fixBlocked = permission?.granted === false || failure !== null;
  const lat = hasFix ? position[1] : NO_FIX.lat;
  const lon = hasFix ? position[0] : NO_FIX.lon;
  const coords = `${lat.toFixed(4)}° N  ${lon.toFixed(4)}° E`;

  const onCopy = async () => {
    // Never put an unconfirmed coordinate on the clipboard: the whole point of the
    // copy button is handing a position to someone who will act on it.
    if (!hasFix) {
      toast(s.active.noFix);
      return;
    }
    await Clipboard.setStringAsync(coords);
    toast(s.active.copied);
  };

  // The Trips tab owns the no-trip case; this component only renders a live trip.
  if (!activeTrip) return null;
  const { tripName, returnDate, lastCheckIn } = activeTrip;
  const trail = localize(activeTrip.trail);

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          // Clears the floating tab bar (64pt tall, sitting insets.bottom + 6 from
          // the edge) so the SOS row is never trapped underneath it.
          { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 96 },
        ]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.trailName} numberOfLines={1}>{tripName || trail.name}</Text>
            {/* Whichever of these we know. The trail name joins in only when the
                title is showing a trip name instead, and an unlocated trail (the
                feed locates 83 of 202) drops the place rather than leaving a gap. */}
            <Text style={styles.trailSub} numberOfLines={1}>
              {[tripName ? trail.name : null, trail.loc, trail.kind ? s.choosing.kind[trail.kind] : null]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
          <View style={styles.offline}>
            <View style={styles.offlineDot} />
            <Text style={styles.offlineText}>{s.active.offline}</Text>
          </View>
        </View>

        {/* The countdown is the single most important number on the screen. */}
        <View style={[styles.clockCard, overdue && { backgroundColor: tint(c.danger, 0.12), borderColor: c.danger }]}>
          <Text style={styles.overline}>{overdue ? s.active.overdue : s.active.deadline}</Text>
          <Text style={[styles.clock, { color: clockColor }]} accessibilityLiveRegion="polite">
            {remainingMs === null ? '—' : formatRemaining(Math.abs(remainingMs))}
          </Text>
          <Text style={styles.clockSub}>
            {overdue ? s.active.overdueBody : `${s.active.until} ${returnDate || '—'}`}
          </Text>
        </View>

        {/* The map sits directly under the clock: on the trail "where am I on the
            route" is the question asked right after "how long have I got". */}
        <RoutePreview trailId={trail.trailId} onExpand={() => setMapOpen(true)} />

        <Pressable
          onPress={onCheckIn}
          accessibilityRole="button"
          accessibilityLabel={s.active.checkIn}
          style={({ pressed }) => [styles.checkIn, pressed && styles.checkInPressed]}>
          <Icon name="shield" size={22} color={c.accInk} />
          <View>
            <Text style={styles.checkInText}>{s.active.checkIn}</Text>
            <Text style={styles.checkInSub}>{s.active.checkInSub}</Text>
          </View>
        </Pressable>

        <Pressable onPress={onExtend} accessibilityRole="button" style={styles.secondary}>
          <Icon name="clock" size={17} color={c.acc} />
          <Text style={styles.secondaryText}>{s.active.extend}</Text>
        </Pressable>

        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.overline}>{s.active.position}</Text>
            {/* "searching…" is only honest while something is actually searching.
                With permission held but location switched off device-wide, nothing
                will ever arrive, and saying so is what lets someone go and fix it. */}
            <Text style={[styles.age, !hasFix && fixBlocked && styles.ageBlocked]}>
              {hasFix
                ? accuracyMeters != null ? `±${Math.round(accuracyMeters)}m` : s.active.live
                : permission?.granted === false ? s.active.noPermission
                : failure === 'servicesOff' ? s.active.locationOff
                : failure === 'unavailable' ? s.active.gpsUnavailable
                : s.active.searching}
            </Text>
          </View>
          <Text
            style={[styles.coords, !hasFix && styles.coordsStale]}
            accessibilityLabel={hasFix ? coords : s.active.noFix}>
            {coords}
          </Text>
          <Pressable onPress={onCopy} accessibilityRole="button" style={styles.copyBtn}>
            <Icon name="copy" size={16} color={c.tprim} />
            <Text style={styles.copyText}>{s.active.copy}</Text>
          </Pressable>

          {/* Everything in this row is measured, and the row disappears when nothing
              is. It used to show the *trail's* high point under the label "elevation"
              on a card headed "your position" — a number that is not where you are —
              beside an invented barometer reading. Neither survives on the screen
              someone reads out to a rescue dispatcher. */}
          {hasFix ? (
            <View style={styles.statRow}>
              {altitudeMeters != null ? (
                <Stat value={`${Math.round(altitudeMeters).toLocaleString()}m`} label={s.active.elevation} />
              ) : null}
              {accuracyMeters != null ? (
                <Stat
                  value={`±${Math.round(accuracyMeters)}m`}
                  label={s.active.accuracy}
                  // Past ~50m the coordinate is a neighbourhood, not a location.
                  tone={accuracyMeters > 50 ? c.warning : undefined}
                />
              ) : null}
            </View>
          ) : null}
        </View>

        <Pressable onPress={() => toast(s.active.sosToast)} accessibilityRole="button" style={styles.sos}>
          <Icon name="alertTriangle" size={20} color={c.danger} />
          <Text style={styles.sosText}>{s.active.sos}</Text>
          <View style={styles.grow} />
          <Icon name="chevronRight" size={18} color={c.danger} />
        </Pressable>

        {/* Ending disarms the switch, so it is a hold rather than a tap — and it sits
            well away from check-in, which gets pressed every few hours. */}
        <HoldButton
          label={s.active.endTrip}
          hint={s.active.endTripHint}
          onComplete={onEndTrip}
          style={styles.endTrip}
        />

        {/* This used to read "Synced … · contact notified". Nothing is synced and no
            contact is notified — there is no backend yet — and of every placeholder in
            the app that is the one a person could actually rely on, on the assumption
            that someone at home already knows where they are. It states what did
            happen until Supabase makes the other sentence true. */}
        <Text style={styles.footer}>
          {lastCheckIn
            ? `${s.active.lastCheckIn} ${formatAgo(now - lastCheckIn)} · ${s.active.localOnly}`
            : s.active.localOnly}
        </Text>
      </ScrollView>

      <FullscreenMap visible={mapOpen} onClose={() => setMapOpen(false)} trailId={trail.trailId} />
    </View>
  );
}

function Stat({ value, label, tone }: { value: string; label: string; tone?: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, tone ? { color: tone } : null]} numberOfLines={1}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={1}>{label}</Text>
    </View>
  );
}

/** Planned return date plus any extensions the user has added. */
function deadlineFrom(returnDate: string, extraHours: number): Date | null {
  const base = parseDate(returnDate);
  if (!base) return null;
  return new Date(base.getTime() + extraHours * 3_600_000);
}

/** "14h 30m" while there is a day or less, "2d 4h" beyond that. */
function formatRemaining(ms: number): string {
  const totalMinutes = Math.floor(ms / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

function formatAgo(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ago`;
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  content: { paddingHorizontal: 16, gap: 12 },

  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 2 },
  headerText: { flex: 1, gap: 2 },
  trailName: { ...type.title, color: c.tprim },
  trailSub: { ...type.label, color: c.tsec },
  offline: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, paddingHorizontal: 10,
    borderRadius: radius.round, backgroundColor: c.raised, borderWidth: 1, borderColor: c.line,
  },
  offlineDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.tmut },
  offlineText: { ...type.caption, color: c.tsec },

  clockCard: {
    backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: radius.lg,
    paddingVertical: 18, paddingHorizontal: 16, alignItems: 'center', gap: 5,
  },
  overline: { ...type.overline, color: c.tmut },
  clock: { ...type.monoDisplay },
  clockSub: { ...type.label, color: c.tsec, textAlign: 'center' },

  checkIn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12,
    backgroundColor: c.acc, borderRadius: radius.md, paddingVertical: 17, paddingHorizontal: 16,
  },
  checkInPressed: { backgroundColor: c.accDeep, transform: [{ scale: 0.99 }] },
  checkInText: { ...type.heading, color: c.accInk },
  checkInSub: { ...type.caption, color: c.accInk, opacity: 0.75 },

  secondary: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 13, borderRadius: radius.md, borderWidth: 1, borderColor: c.line,
  },
  secondaryText: { ...type.label, color: c.tprim },

  card: { backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: radius.lg, padding: 14, gap: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  age: { ...type.mono, fontSize: 12, color: c.tmut },
  ageBlocked: { color: c.warning },
  // Large, tabular, high contrast: this gets read aloud to a rescue dispatcher.
  coords: { ...type.monoLarge, color: c.tprim },
  /** Dimmed while there is no fix, so a placeholder never reads as a reading. */
  coordsStale: { color: c.tmut },
  copyBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
    height: 44, borderRadius: radius.sm, backgroundColor: c.raised, borderWidth: 1, borderColor: c.line,
  },
  copyText: { ...type.label, color: c.tprim },

  statRow: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, backgroundColor: c.bg, borderRadius: radius.sm, paddingVertical: 8, paddingHorizontal: 10, gap: 1 },
  statValue: { ...type.mono, fontSize: 14, color: c.tprim },
  statLabel: { ...type.caption, color: c.tmut },

  sos: {
    flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 14,
    borderRadius: radius.md, backgroundColor: tint(c.danger, 0.12),
  },
  sosText: { ...type.bodySemibold, color: c.danger },
  grow: { flex: 1 },

  endTrip: { marginTop: 4 },
  footer: { ...type.caption, color: c.tmut, textAlign: 'center', marginTop: 2 },

  empty: { alignItems: 'center', paddingHorizontal: 32, gap: 10 },
  emptyTitle: { ...type.heading, color: c.tprim, marginTop: 6 },
  emptyBody: { ...type.body, color: c.tsec, textAlign: 'center' },
  primary: {
    marginTop: 8, backgroundColor: c.acc, borderRadius: radius.md,
    paddingVertical: 14, paddingHorizontal: 22, minHeight: 48, justifyContent: 'center',
  },
  primaryText: { ...type.bodySemibold, color: c.accInk },
}));
