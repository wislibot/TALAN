/**
 * CHECKPOINT 0 and 2 probe — the native plumbing and the write path, before any real
 * UI exists.
 *
 * It answers three questions, in order:
 *   0. does starting the task put a foreground-service notification in the shade?
 *   1. does the real `appendPoints` stay flat over 20,000 rows on this phone?
 *   2. after a walk with the screen off, are the points actually in the database?
 *
 * It runs a real session lifecycle (create → record → finish) because the background
 * task appends to whatever session is open, and with none open it correctly drops
 * every batch. `useTrackRecorder` supersedes all of this in Phase 3.
 *
 * Self-contained, so deleting this file and its one usage in Profile removes the
 * whole thing. Copy is hardcoded English rather than going through i18n on purpose:
 * no user ever sees it, and a translation key for a probe would outlive the probe.
 *
 * Visible in dev, or in a build made explicitly for a checkpoint. The flag exists
 * because these have to be verified on a real phone and `__DEV__` is false in a
 * release APK — without it the probe silently renders nothing in the one build that
 * needs it. EXPO_PUBLIC_* is inlined at bundle time, so an ordinary release that
 * does not set it cannot show this.
 */
import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { runStorageBenchmark } from '@/lib/tracking/bench';
import { TRACK_TASK } from '@/lib/tracking/constants';
import { describeDiagnosis, diagnoseSession } from '@/lib/tracking/diagnose';
import {
  createSession,
  finishSession,
  getLatestSession,
  getOpenSession,
  markServiceStarted,
  type TrackSession,
} from '@/lib/tracking/db';
import {
  checkNotificationPermission,
  requestNotificationPermission,
} from '@/lib/tracking/notifications';
import { recordingOptions } from '@/lib/tracking/options';
import { RAW_TRACK_KEY, readPreference, writePreference } from '@/state/preferences';
import { makeStyles } from '@/state/ThemeContext';
import { radius, tint } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

export function TrackServiceProbe() {
  const styles = useStyles();
  const [running, setRunning] = useState<boolean | null>(null);
  const [notif, setNotif] = useState<string>('?');
  const [session, setSession] = useState<TrackSession | null>(null);
  const [note, setNote] = useState('');
  const [bench, setBench] = useState<string[]>([]);
  const [diag, setDiag] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // Draws the stored fixes over the recorded line, in magenta, so the smoothing can be
  // judged on a real walk rather than argued about. Maps read it when they mount.
  const [rawLine, setRawLine] = useState(
    () => readPreference(RAW_TRACK_KEY, ['on', 'off'] as const, 'off') === 'on',
  );

  const refresh = useCallback(async () => {
    try {
      setNotif(await checkNotificationPermission());
      setRunning(await Location.hasStartedLocationUpdatesAsync(TRACK_TASK));
      setSession((await getOpenSession()) ?? (await getLatestSession()));
    } catch (e) {
      setRunning(null);
      setNote(String(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const start = async () => {
    setBusy(true);
    setNote('');
    try {
      // Foreground first: background can only be granted on top of it, and asking in
      // the wrong order is a denial on both platforms.
      const fg = await Location.requestForegroundPermissionsAsync();
      if (!fg.granted) {
        setNote(`foreground: ${fg.status}`);
        return;
      }
      const bg = await Location.requestBackgroundPermissionsAsync();
      if (!bg.granted) {
        setNote(`background: ${bg.status} — the service will not survive a lock`);
      }

      // Without this the service still starts and still tracks, but its notification
      // is silently suppressed — the failure this probe was written to catch.
      const perm = await requestNotificationPermission();
      if (perm !== 'granted' && perm !== 'not-required') {
        setNote(
          `notifications: ${perm} — recording will run with nothing visible` +
            (perm === 'blocked' ? '; enable it in system settings' : ''),
        );
      }

      // The task appends to whatever session is open. Reuse one if a previous run
      // left it behind rather than opening a second — two open sessions would make
      // "which one is live" ambiguous for the task.
      const open = await getOpenSession();
      const id = open?.id ?? `probe-${Date.now()}`;
      if (!open) await createSession(id, Date.now());

      // Starting a second service duplicates every point, so check before starting.
      if (!(await Location.hasStartedLocationUpdatesAsync(TRACK_TASK))) {
        // Same stamp as the recorder, or the probe measures a warm-up production dropped.
        await markServiceStarted(id, Date.now());
        await Location.startLocationUpdatesAsync(
          TRACK_TASK,
          recordingOptions('Recording your track', 'Talan is following your route. Tap to open.'),
        );
      }
      setNote((n) => n || `recording into ${id}`);
    } catch (e) {
      setNote(`start failed: ${String(e)}`);
    } finally {
      setBusy(false);
      await refresh();
    }
  };

  const stop = async () => {
    setBusy(true);
    setNote('');
    try {
      // Stopping a task that was never started throws, so check the real state
      // rather than what this component last rendered.
      if (await Location.hasStartedLocationUpdatesAsync(TRACK_TASK)) {
        await Location.stopLocationUpdatesAsync(TRACK_TASK);
      }
      const open = await getOpenSession();
      if (open) await finishSession(open.id, 'saved', 'probe run');
      setNote('stopped and saved');
    } catch (e) {
      setNote(`stop failed: ${String(e)}`);
    } finally {
      setBusy(false);
      await refresh();
    }
  };

  // Turns "points landed" into evidence about continuity, batching and accuracy —
  // the things the field-test matrix actually asks about.
  const analyse = async () => {
    setBusy(true);
    try {
      const target = (await getOpenSession()) ?? (await getLatestSession());
      if (!target) {
        setDiag(['no session to analyse']);
        return;
      }
      const d = await diagnoseSession(target.id);
      setDiag(d ? [target.id, ...describeDiagnosis(d)] : [`${target.id}: no points`]);
    } catch (e) {
      setDiag([`failed: ${String(e)}`]);
    } finally {
      setBusy(false);
    }
  };

  // CHECKPOINT 1, device half. Destructive — wipes every stored track first.
  const runBench = async () => {
    setBusy(true);
    setBench(['running 20,000 points…']);
    try {
      const r = await runStorageBenchmark(20_000, 20, (done, of) => setBench([`${done} / ${of}…`]));
      setBench([
        ...r.marks.map((m) => `after ${m.at}: ${m.msPerThousand.toFixed(0)} ms/1k`),
        `total ${(r.totalMs / 1000).toFixed(1)}s · ${r.accepted} kept · ${r.dropped} dropped`,
        `${r.distanceKm.toFixed(1)} km · ${r.ascentM.toFixed(0)} m ascent`,
        r.flat ? 'FLAT — cost does not grow' : 'DEGRADING — cost grows with table size',
      ]);
    } catch (e) {
      setBench([`failed: ${String(e)}`]);
    } finally {
      setBusy(false);
      await refresh();
    }
  };

  if (!__DEV__ && process.env.EXPO_PUBLIC_TRACK_PROBE !== '1') return null;

  const lastFix = session?.last_at ? new Date(session.last_at).toLocaleTimeString() : '—';

  return (
    <View style={styles.wrap}>
      <Text style={styles.head}>DEV · track recording probe</Text>

      <Text style={styles.state}>
        service {running === null ? 'unknown' : running ? 'RUNNING' : 'stopped'} · notifications{' '}
        {notif}
      </Text>

      {session ? (
        <Text style={styles.state}>
          {session.status} · {session.point_count} pts ·{' '}
          {(session.distance_m / 1000).toFixed(2)} km · {session.ascent_m.toFixed(0)} m asc · last{' '}
          {lastFix}
        </Text>
      ) : (
        <Text style={styles.state}>no session yet</Text>
      )}

      <View style={styles.row}>
        <Pressable
          onPress={start}
          disabled={busy}
          style={[styles.btn, busy && styles.btnBusy]}
          accessibilityRole="button">
          <Text style={styles.btnText}>Start</Text>
        </Pressable>
        <Pressable
          onPress={stop}
          disabled={busy}
          style={[styles.btn, busy && styles.btnBusy]}
          accessibilityRole="button">
          <Text style={styles.btnText}>Stop</Text>
        </Pressable>
        <Pressable
          onPress={refresh}
          disabled={busy}
          style={[styles.btn, busy && styles.btnBusy]}
          accessibilityRole="button">
          <Text style={styles.btnText}>Refresh</Text>
        </Pressable>
      </View>

      {note ? <Text style={styles.note}>{note}</Text> : null}

      <Pressable
        onPress={() => {
          const next = !rawLine;
          setRawLine(next);
          writePreference(RAW_TRACK_KEY, next ? 'on' : 'off');
        }}
        accessibilityRole="switch"
        accessibilityState={{ checked: rawLine }}
        style={styles.btn}>
        <Text style={styles.btnText}>Raw fixes on the map: {rawLine ? 'ON' : 'off'}</Text>
      </Pressable>
      <Text style={styles.note}>
        Draws the stored fixes in magenta over the recorded line. Takes effect the next time a
        map opens.
      </Text>

      <Pressable
        onPress={analyse}
        disabled={busy}
        accessibilityRole="button"
        style={[styles.btn, busy && styles.btnBusy]}>
        <Text style={styles.btnText}>Analyse last session</Text>
      </Pressable>
      {diag.map((line) => (
        <Text key={line} style={styles.note}>
          {line}
        </Text>
      ))}

      <Pressable
        onPress={runBench}
        disabled={busy}
        accessibilityRole="button"
        style={[styles.btn, busy && styles.btnBusy]}>
        <Text style={styles.btnText}>Storage benchmark (wipes tracks)</Text>
      </Pressable>
      {bench.map((line) => (
        <Text key={line} style={styles.note}>
          {line}
        </Text>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    gap: 8,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: c.warning,
    backgroundColor: tint(c.warning, 0.08),
  },
  head: { fontFamily: fonts.bold, fontSize: 12, color: c.warning },
  state: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.tsec },
  row: { flexDirection: 'row', gap: 10 },
  btn: {
    flex: 1,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.card,
  },
  btnBusy: { opacity: 0.5 },
  btnText: { fontFamily: fonts.semibold, fontSize: 14, color: c.tprim },
  note: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.tmut },
}));
