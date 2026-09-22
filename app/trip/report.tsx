/**
 * Writing up a trip for the people who go next.
 *
 * Reached from two places, and it matters that they are different:
 *
 *   A COMPLETED TRIP — a plan that was carried out. The trail is known, the check-ins
 *   are known, and the distance is not: nothing recorded it.
 *
 *   A FREEROAM RECORDING — a walk with no plan behind it. There is no trail, so the
 *   place is reverse-geocoded from the first fix and edited by the author. But the
 *   recorder measured distance, ascent and moving time, so those are real here in a way
 *   they can never be on a trip report.
 *
 * The screen is one screen because the *writing* is identical; only what it can honestly
 * attach differs.
 *
 * The framing throughout is "the next party", not "your followers". A trail report on a
 * safety app is a favour to a stranger who has not left yet, and the screen is written to
 * be declined: every field but the headline is optional, and Done is always one tap away.
 *
 * Two gates sit in front of publishing, and only one of them is this screen's:
 *
 * **A name.** `profiles` was created in 0001 and never written to, because nothing had
 * needed a name until somebody's words were going to appear beside one. First publish is
 * the moment it starts mattering, so it is where the app asks.
 *
 * **THE ROUTE IS THE SENSITIVE PART.** A recorded line starts where somebody parked or
 * slept. Trimming happens here, on the device, before anything is uploaded — the
 * untrimmed track never leaves the phone. It defaults to on, because the person who most
 * needs it is the one who will never go looking for the setting.
 *
 * **An account.** Enforced by a restrictive RLS policy on `is_anonymous`, not by this
 * file — see `supabase/migrations/0004_trip_reports.sql`. The check below is a courtesy
 * that turns a silent 403 into an explanation and a way forward. It is deliberately not
 * the enforcement, because a check the client can skip is not a gate.
 *
 * Reading the feed never requires either. Conditions are the safety feature; a byline is
 * what publishing costs.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { formatDistance } from '@/components/record/RecordStats';
import { useToast } from '@/components/ui/Toast';
import { useLocalizeTrail } from '@/hooks/use-localize-trail';
import { useLanguage, useStrings } from '@/i18n';
import { getDisplayName, publishReport, setDisplayName } from '@/lib/feed';
import { reversePlace } from '@/lib/geocode';
import { getAuthState } from '@/lib/supabase';
import { getPointsSince, getSessionStats, type TrackSession } from '@/lib/tracking/db';
import {
  DEFAULT_TRIM_M,
  prepareRoute,
  type Coord,
  type PreparedRoute,
} from '@/lib/tracking/simplify';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { useTrip } from '@/state/TripContext';
import { Switch } from '@/components/ui/Switch';
import { radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

/** Long enough to be a sentence, short enough to be a headline. */
const TITLE_MAX = 90;
/** A heads-up nobody reads to the end is not a heads-up. */
const HEADS_UP_MAX = 280;
const BODY_MAX = 2000;

/**
 * How much of each end the author can choose to hide.
 *
 * Offered as a few fixed distances rather than a slider: the question is "roughly how
 * far from my car" and nobody has an opinion about 137 metres. Zero is included and
 * unmarked, because turning it off from a real trailhead is a legitimate choice.
 */
const TRIM_CHOICES = [0, 100, DEFAULT_TRIM_M, 500] as const;

export default function ReportScreen() {
  const { id, sessionId } = useLocalSearchParams<{ id?: string; sessionId?: string }>();
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { trips } = useTrip();
  const localize = useLocalizeTrail();
  const { lang } = useLanguage();
  // Read by the load effect below without being one of its triggers: the recording is
  // read once per session, and a language switch must not re-read it (or pay for a
  // second reverse geocode whose answer `prev || named` would discard anyway).
  const langRef = useRef(lang);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  const trip = id ? trips.find((t) => t.id === id) : undefined;

  /** The recording behind this report, when there is one. */
  const [session, setSession] = useState<TrackSession | null>(null);
  /** Every accepted fix, as `[lng, lat]`. Kept raw — trimming measures along real walking. */
  const [rawCoords, setRawCoords] = useState<Coord[]>([]);
  const [place, setPlace] = useState('');
  const [shareRoute, setShareRoute] = useState(true);
  const [trimM, setTrimM] = useState<number>(DEFAULT_TRIM_M);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [headsUp, setHeadsUp] = useState('');
  const [name, setName] = useState('');
  /** Null while unknown; '' means signed in with no name chosen yet. */
  const [savedName, setSavedName] = useState<string | null>(null);
  const [anonymous, setAnonymous] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void getAuthState().then((a) => {
      if (alive) setAnonymous(a.isAnonymous || !a.signedIn);
    });
    void getDisplayName().then((n) => {
      if (!alive) return;
      setSavedName(n ?? '');
      if (n) setName(n);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Prefill from the trip: its own name, else the trail's. Editable — a headline about
  // conditions is a different sentence from the name of a plan.
  useEffect(() => {
    if (trip && !title) setTitle((trip.tripName || localize(trip.trail).name).slice(0, TITLE_MAX));
  }, [trip, title, localize]);

  /**
   * Load the recording, its geometry, and a guess at where it happened.
   *
   * The points are read once and held raw. Trimming and simplifying are applied at
   * publish time from this array, so moving the trim slider costs nothing and — more
   * importantly — the full-resolution track stays in this component and is never what
   * gets uploaded.
   */
  useEffect(() => {
    if (!sessionId) return;
    let alive = true;

    void (async () => {
      const stats = await getSessionStats(sessionId).catch(() => null);
      if (alive && stats) {
        setSession(stats);
        if (stats.name) setTitle((prev) => prev || stats.name!.slice(0, TITLE_MAX));
      }

      const points = await getPointsSince(sessionId, -1).catch(() => []);
      if (!alive) return;
      // Flagged points are dropped rather than drawn dashed: a route somebody will
      // follow has one line, and a fix the recorder distrusted has no business bending
      // it. `RouteSketch` on the summary screen makes the same call.
      const coords = points.filter((pt) => pt.valid === 1).map((pt) => [pt.lng, pt.lat] as Coord);
      setRawCoords(coords);

      // A name for a walk that has none. Best effort — a report finished out of signal
      // is still publishable later, with the field simply blank.
      if (coords.length > 0) {
        const named = await reversePlace(
          coords[0][0],
          coords[0][1],
          process.env.EXPO_PUBLIC_MAPBOX_TOKEN,
          undefined,
          langRef.current,
        );
        if (alive && named) setPlace((prev) => prev || named);
      }
    })();

    return () => {
      alive = false;
    };
  }, [sessionId]);

  /**
   * What would actually be published, recomputed as the trim changes.
   *
   * Shown to the author before they commit: how many points, how long the visible line
   * is, and — when a short walk trims away to nothing — that there is no route left to
   * share at all.
   */
  const preparedRoute: PreparedRoute | null = useMemo(
    () => (rawCoords.length > 1 ? prepareRoute(rawCoords, trimM) : null),
    [rawCoords, trimM],
  );

  const onPublish = async () => {
    if ((!trip && !session) || !title.trim()) return;
    setBusy(true);
    setError(null);

    // Save the name first. Publishing under a name that failed to save would attribute
    // the report to "A Talan walker" with no way to tell why.
    if (name.trim() && name.trim() !== savedName) {
      const named = await setDisplayName(name);
      if (!named) {
        setBusy(false);
        setError(s.report.failed);
        return;
      }
    }

    /**
     * Wall clock from setting off to closing out.
     *
     * The first check-in is created by `startTrip` at the moment the switch is armed, so
     * it is the departure — more honest than the planned start date, which is what
     * somebody typed into a wizard days earlier.
     */
    const departed = trip?.checkIns?.[0]?.at ?? null;
    const tripOutMs =
      departed && trip?.completedAt ? Math.max(0, trip.completedAt - departed) : null;
    // For a recording, wall clock is start-to-end of the session itself.
    const sessionOutMs =
      session?.ended_at != null ? Math.max(0, session.ended_at - session.started_at) : null;

    const reportId = await publishReport({
      localTripId: trip?.id ?? null,
      localSessionId: session?.id ?? null,
      trail: trip?.trail ?? null,
      place: session ? place : null,
      title: title.trim(),
      body,
      headsUp,
      checkIns: trip?.checkInCount ?? 0,
      // A trip is safe when it was closed out. A freeroam recording has no dead-man's
      // switch behind it, so it makes no such claim rather than a hollow one.
      safe: trip ? trip.status === 'completed' : false,
      outMs: tripOutMs ?? sessionOutMs,
      distanceM: session?.distance_m ?? null,
      ascentM: session?.ascent_m ?? null,
      movingMs: session?.moving_ms ?? null,
      activity: session?.activity ?? null,
      // Only ever the prepared line: trimmed and simplified, never the raw track.
      route: shareRoute && preparedRoute && preparedRoute.coords.length > 1 ? preparedRoute : null,
    });
    setBusy(false);

    if (!reportId) {
      setError(s.report.failed);
      return;
    }
    toast(s.report.published);
    router.replace('/(tabs)');
  };

  const topBar = (
    <View style={styles.topBar}>
      <Pressable
        onPress={() => router.back()}
        accessibilityRole="button"
        accessibilityLabel={s.common.back}
        hitSlop={12}>
        <Icon name="back" size={22} color={c.tprim} />
      </Pressable>
      <Text style={styles.title}>{s.report.title}</Text>
    </View>
  );

  // The account gate. Rendered only once `anonymous` has actually resolved, so it never
  // flashes at somebody who does have an account.
  if (anonymous === true) {
    return (
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}>
        {topBar}
        <View style={styles.card}>
          <Text style={styles.heading}>{s.report.needsAccountTitle}</Text>
          <Text style={styles.bodyText}>{s.report.needsAccountBody}</Text>
          <Pressable
            onPress={() => router.push('/account')}
            accessibilityRole="button"
            style={styles.cta}>
            <Text style={styles.ctaText}>{s.report.needsAccountCta}</Text>
          </Pressable>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 40 },
      ]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}>
      {topBar}

      <Text style={styles.intro}>{s.report.intro}</Text>

      {/* Asked once, on the first publish, and then never again. */}
      {savedName === '' ? (
        <Field
          label={s.report.nameLabel}
          hint={s.report.nameHint}
          value={name}
          onChangeText={setName}
          placeholder={s.report.namePlaceholder}
          maxLength={40}
        />
      ) : null}

      <Field
        label={s.report.titleLabel}
        value={title}
        onChangeText={setTitle}
        placeholder={s.report.titlePlaceholder}
        maxLength={TITLE_MAX}
      />

      {/* Only for a recording. A trip already knows its trail, and asking again would be
          asking somebody to name a place the app named for them an hour ago. */}
      {session ? (
        <Field
          label={s.report.placeLabel}
          hint={s.report.placeHint}
          value={place}
          onChangeText={setPlace}
          placeholder={s.report.placePlaceholder}
          maxLength={60}
        />
      ) : null}

      <Field
        label={s.report.bodyLabel}
        value={body}
        onChangeText={setBody}
        placeholder={s.report.bodyPlaceholder}
        maxLength={BODY_MAX}
        multiline
        tall
      />

      {/* Given the warning colour here as well as on the card, so what it will look like
          to the next party is visible while it is being written. */}
      <Field
        label={s.report.headsUpLabel}
        hint={s.report.headsUpHint}
        value={headsUp}
        onChangeText={setHeadsUp}
        placeholder={s.report.headsUpPlaceholder}
        maxLength={HEADS_UP_MAX}
        multiline
        warn
      />

      {/* The route, and the distance the author is keeping to themselves. */}
      {rawCoords.length > 1 ? (
        <View style={styles.card}>
          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={styles.heading}>{s.report.shareRoute}</Text>
              <Text style={styles.bodyText}>{s.report.shareRouteHint}</Text>
            </View>
            <Switch value={shareRoute} onValueChange={setShareRoute} />
          </View>

          {shareRoute ? (
            <>
              <Text style={styles.fieldLabel}>{s.report.trimLabel}</Text>
              <Text style={styles.fieldHint}>{s.report.trimHint}</Text>
              <View style={styles.trimRow} accessibilityRole="radiogroup">
                {TRIM_CHOICES.map((m) => {
                  const active = trimM === m;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => setTrimM(m)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      style={[styles.trim, active && styles.trimOn]}>
                      <Text style={[styles.trimText, active && styles.trimTextOn]}>
                        {m === 0 ? s.report.trimOff : `${m}m`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* What will actually be published, before it is. A short walk can trim
                  away entirely, and that is worth saying plainly rather than letting
                  somebody publish a post whose route badge opens to nothing. */}
              <Text style={styles.bodyText}>
                {preparedRoute && preparedRoute.coords.length > 1
                  ? s.report.routeSummary
                      .replace('{n}', String(preparedRoute.pointCount))
                      .replace('{d}', formatDistance(preparedRoute.distanceM))
                  : s.report.routeTrimmedAway}
              </Text>
            </>
          ) : null}
        </View>
      ) : null}

      <Pressable
        onPress={onPublish}
        disabled={busy || !title.trim() || (!trip && !session)}
        accessibilityRole="button"
        accessibilityState={{ disabled: busy || !title.trim(), busy }}
        style={[styles.cta, (busy || !title.trim() || (!trip && !session)) && styles.ctaOff]}>
        {busy ? (
          <ActivityIndicator color={c.accInk} />
        ) : (
          <Text style={styles.ctaText}>{s.report.publish}</Text>
        )}
      </Pressable>

      {error ? (
        <View style={styles.error} accessibilityLiveRegion="polite">
          <Icon name="alertTriangle" size={15} color={c.danger} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

/** A labelled input, with an optional explanation of what the field is for. */
function Field({
  label,
  hint,
  tall,
  warn,
  ...input
}: {
  label: string;
  hint?: string;
  tall?: boolean;
  warn?: boolean;
} & React.ComponentProps<typeof TextInput>) {
  const c = useColors();
  const styles = useStyles();
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
      <TextInput
        {...input}
        accessibilityLabel={label}
        placeholderTextColor={c.tmut}
        textAlignVertical={input.multiline ? 'top' : 'center'}
        style={[styles.input, tall && styles.inputTall, warn && styles.inputWarn]}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  content: { paddingHorizontal: 20, gap: 20 },

  topBar: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  title: { ...type.display, color: c.tprim, flexShrink: 1 },
  intro: { ...type.body, color: c.tsec },

  card: {
    backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
    borderRadius: radius.lg, padding: 18, gap: 14,
  },
  heading: { ...type.heading, color: c.tprim },
  bodyText: { ...type.body, color: c.tsec },

  field: { gap: 6 },
  fieldLabel: { ...type.overline, color: c.tmut },
  fieldHint: { ...type.caption, lineHeight: 17, color: c.tmut },
  // 52pt: aimed at with a thumb, sometimes in gloves, sometimes in a car park.
  input: {
    minHeight: 52, paddingHorizontal: 14, paddingVertical: 14, borderRadius: radius.md,
    backgroundColor: c.raised, borderWidth: 1, borderColor: c.line, ...type.body, color: c.tprim,
  },
  inputTall: { minHeight: 128 },

  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  switchText: { flex: 1, gap: 4 },
  trimRow: { flexDirection: 'row', gap: 8 },
  // 48pt tall, like every other choice row in the app — gloves, car parks, cold hands.
  trim: {
    flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center',
    borderRadius: radius.md, backgroundColor: c.raised, borderWidth: 1, borderColor: c.line,
  },
  trimOn: { backgroundColor: tint(c.acc, 0.16), borderColor: c.acc },
  trimText: { ...type.labelSemibold, color: c.tsec },
  trimTextOn: { color: c.acc },
  // Same colour it will carry on the card, so a warning looks like one while written.
  inputWarn: { borderColor: tint(c.warning, 0.5) },

  cta: {
    minHeight: 48, alignItems: 'center', justifyContent: 'center',
    borderRadius: radius.md, backgroundColor: c.acc,
  },
  ctaOff: { opacity: 0.5 },
  ctaText: { ...type.bodySemibold, color: c.accInk },

  error: {
    flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12,
    borderRadius: radius.md, backgroundColor: tint(c.danger, 0.12),
  },
  errorText: { ...type.caption, color: c.danger, flex: 1 },
}));
