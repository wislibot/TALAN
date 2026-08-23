/**
 * The live-recording indicator, and the way back to it.
 *
 * Leaving the record screen used to hide the fact that a recording was still running.
 * The foreground-service notification says so in the shade, but inside the app there was
 * nothing: the GPS kept logging, the battery kept draining, and the only route back was
 * remembering which screen it had been on. For an app whose recording can run for eight
 * hours that is the wrong default — you should never have to remember.
 *
 * Two rules this must not break:
 *
 * **It does not scroll away.** `TalanTabBar` hides itself on scroll through
 * `useChrome()`, and copying that here would be a defect rather than consistency: a
 * safety indicator that disappears when you flick the feed is worse than no indicator,
 * because it teaches you that absence means "not recording".
 *
 * **It owns no recording state.** `useTrackRecorder` is the state machine — start, stop,
 * pause, crash recovery — and mounting a second copy of it here would mean two things
 * able to adopt or recover the same session. This reads the database and nothing else.
 * That also means it survives the app being killed mid-recording: the row is still open
 * and the service is still running, so the bar reappears on launch with no handshake.
 *
 * **An open row is not proof of recording, though**, and that distinction is the whole
 * reason this bar can be trusted. The row stays open whether the service is alive or the
 * app was force-stopped and took it down with it. Reporting the second case as
 * "Recording", with a clock counting up, is the exact defect the scroll rule above guards
 * against — a safety indicator asserting something untrue.
 *
 * `hasStartedLocationUpdatesAsync` is not enough to tell them apart. Measured on a device:
 * force-stop the app, relaunch, and it still answers **true** with no foreground service
 * and no notification anywhere in the system — it reports a persisted intent to record,
 * not a running task. So liveness is judged on `last_batch_at`, the heartbeat stamped on
 * every delivered batch whether or not any fix survived the jitter gate. That measures
 * delivery rather than intent, which is the thing actually being claimed.
 */
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { formatDistance, formatDuration } from '@/components/record/RecordStats';
import { useStrings } from '@/i18n';
import { TRACK_TASK } from '@/lib/tracking/constants';
import { getOpenSession, type TrackSession } from '@/lib/tracking/db';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { TAB_BAR_CLEARANCE, TAB_BAR_HEIGHT, radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

/**
 * How often to look for an open session.
 *
 * Slower than the record screen's 1 Hz on purpose. This is a "yes, still going" light,
 * not an instrument, and the query — one row from a table with a handful of rows — is not
 * worth running every second for the whole life of the app. The clock in the label is
 * derived locally between polls, so it still counts up smoothly at 1 Hz.
 */
const POLL_MS = 4_000;

/**
 * How stale the heartbeat may get before the bar stops claiming to record.
 *
 * Deliberately generous. `deferredUpdatesInterval` is 15 s, so a healthy service stamps
 * far inside this even standing still, and three minutes of genuine silence is worth
 * surfacing whatever caused it. Short thresholds would cry wolf in a tunnel; this one only
 * fires when something is actually wrong.
 */
const HEARTBEAT_STALE_MS = 180_000;

export function RecordingBar() {
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();

  const [session, setSession] = useState<TrackSession | null>(null);
  /** Whether the background task is genuinely running behind that open row. */
  const [live, setLive] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const appState = useRef(AppState.currentState);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setInterval> | null = null;

    const poll = async () => {
      const row = await getOpenSession().catch(() => null);
      if (!alive) return;
      setSession(row);
      if (!row) return;

      // Both signals, and the weaker one cannot rescue the stronger. The OS flag alone
      // survives a force-stop; the heartbeat alone would be absent for the first few
      // seconds of a genuine recording, before any batch has landed.
      const registered = await Location.hasStartedLocationUpdatesAsync(TRACK_TASK).catch(
        () => true,
      );
      const beat = row.last_batch_at;
      const fresh = beat == null ? Date.now() - row.started_at < HEARTBEAT_STALE_MS
        : Date.now() - beat < HEARTBEAT_STALE_MS;
      if (alive) setLive(registered && fresh);
    };

    const start = () => {
      if (timer) return;
      void poll();
      timer = setInterval(poll, POLL_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };

    start();
    // Backgrounded, nobody can see this bar, so nothing needs to be asked of the
    // database. The service keeps recording either way — that is its whole job.
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active' && appState.current !== 'active') start();
      else if (next !== 'active') stop();
      appState.current = next;
    });

    return () => {
      alive = false;
      stop();
      sub.remove();
    };
  }, []);

  // The clock ticks locally so the label does not jump in four-second steps.
  useEffect(() => {
    if (!session) return;
    const t = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(t);
  }, [session]);

  if (!session) return null;

  const paused = session.status === 'paused';
  const elapsedMs = Math.max(0, now - session.started_at);
  const label = !live
    ? s.record.barStopped
    : paused
      ? s.record.barPaused
      : s.record.barRecording;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        // Above the tab pill, measured from the same tokens the pill positions itself
        // with — see TAB_BAR_HEIGHT for why those are not two hard-coded 64s.
        {
          bottom:
            Math.max(insets.bottom, 12) + TAB_BAR_CLEARANCE + TAB_BAR_HEIGHT + TAB_BAR_CLEARANCE,
        },
      ]}>
      <Pressable
        onPress={() => router.push('/freeroam')}
        accessibilityRole="button"
        accessibilityLabel={[
          label,
          formatDistance(session.distance_m),
          formatDuration(elapsedMs),
          s.record.barReturn,
        ].join('. ')}
        style={styles.bar}>
        {/* Hollow when paused, filled when running — the same language as the controls
            on the record screen, so the two never disagree about what is happening. */}
        {/* Filled while running, hollow when paused, muted when the session is orphaned —
            three states because the bar now reports three. */}
        <View style={[styles.dot, (paused || !live) && styles.dotPaused, !live && styles.dotDead]} />
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        <Text style={styles.value} numberOfLines={1}>
          {/* No clock on a dead session: it would keep counting time nobody walked. */}
          {live
            ? `${formatDistance(session.distance_m)} · ${formatDuration(elapsedMs)}`
            : formatDistance(session.distance_m)}
        </Text>
        <Icon name="chevronRight" size={15} color={c.tmut} />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  // paddingHorizontal here rather than margin on the bar — see TalanTabBar's wrap.
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 16 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    // Same width budget as the tab pill, so the two read as one stack.
    width: '100%',
    maxWidth: 380,
    alignSelf: 'stretch',
    paddingHorizontal: 14,
    height: 42,
    borderRadius: radius.pill,
    backgroundColor: c.raised,
    borderWidth: 1,
    // Bordered in the record colour rather than the usual hairline: this is the one
    // piece of chrome that has to be findable without being read.
    borderColor: tint(c.danger, 0.5),
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.danger },
  dotPaused: { backgroundColor: 'transparent', borderWidth: 2, borderColor: c.danger },
  dotDead: { borderColor: c.tmut },
  label: { ...type.captionMedium, color: c.tprim },
  value: { ...type.caption, color: c.tsec, flex: 1, textAlign: 'right' },
}));
