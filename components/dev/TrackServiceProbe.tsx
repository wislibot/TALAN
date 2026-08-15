/**
 * CHECKPOINT 0 probe — proves the native plumbing works before any logic exists.
 *
 * It answers exactly one question: does starting the task put a persistent
 * foreground-service notification in the shade, and does stopping it remove one?
 * If that does not work, nothing built on top of it can.
 *
 * Self-contained, so deleting this file and its one usage in Profile removes the
 * whole thing. Copy is hardcoded English rather than going through i18n on purpose:
 * no user ever sees it, and a translation key for a probe would outlive the probe.
 *
 * Visible in dev, or in a build made explicitly for the checkpoint. The flag exists
 * because CHECKPOINT 0 has to be verified on a real phone and `__DEV__` is false in
 * a release APK — without it the probe silently renders nothing in the one build
 * that needs it. EXPO_PUBLIC_* is inlined at bundle time, so an ordinary release
 * that does not set it cannot show this.
 *
 * Delete once CHECKPOINT 2 passes — `useTrackRecorder` supersedes it.
 */
import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { runStorageBenchmark } from '@/lib/tracking/bench';
import { TRACK_TASK } from '@/lib/tracking/constants';
import { recordingOptions } from '@/lib/tracking/options';
import {
  checkNotificationPermission,
  requestNotificationPermission,
} from '@/lib/tracking/notifications';
import { makeStyles } from '@/state/ThemeContext';
import { radius, tint } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

export function TrackServiceProbe() {
  const styles = useStyles();
  const [running, setRunning] = useState<boolean | null>(null);
  const [note, setNote] = useState('');
  const [notif, setNotif] = useState<string>('?');
  const [bench, setBench] = useState<string[]>([]);
  const [benching, setBenching] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setNotif(await checkNotificationPermission());
      setRunning(await Location.hasStartedLocationUpdatesAsync(TRACK_TASK));
    } catch (e) {
      setRunning(null);
      setNote(String(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const start = async () => {
    setNote('');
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
    // is silently suppressed — the exact failure this probe exists to catch.
    const notif = await requestNotificationPermission();
    if (notif !== 'granted' && notif !== 'not-required') {
      setNote(
        `notifications: ${notif} — recording will run with no visible notification` +
          (notif === 'blocked' ? '; enable it in system settings' : ''),
      );
    }

    try {
      await Location.startLocationUpdatesAsync(
        TRACK_TASK,
        recordingOptions('Recording your track', 'Talan is following your route. Tap to open.'),
      );
      setNote((n) => n || 'started — check the notification shade');
    } catch (e) {
      setNote(`start failed: ${String(e)}`);
    }
    await refresh();
  };

  const stop = async () => {
    setNote('');
    try {
      // Stopping a task that was never started throws, so guard on the real state
      // rather than on what this component last rendered.
      if (await Location.hasStartedLocationUpdatesAsync(TRACK_TASK)) {
        await Location.stopLocationUpdatesAsync(TRACK_TASK);
      }
      setNote('stopped');
    } catch (e) {
      setNote(`stop failed: ${String(e)}`);
    }
    await refresh();
  };

  // CHECKPOINT 1 on-device half. Destructive — wipes every stored track first.
  const runBench = async () => {
    setBenching(true);
    setBench(['running 20,000 points…']);
    try {
      const r = await runStorageBenchmark(20_000, 20, (done, of) =>
        setBench([`${done} / ${of}…`]),
      );
      setBench([
        ...r.marks.map((m) => `after ${m.at}: ${m.msPerThousand.toFixed(0)} ms/1k`),
        `total ${(r.totalMs / 1000).toFixed(1)}s · ${r.accepted} kept · ${r.dropped} dropped`,
        `${r.distanceKm.toFixed(1)} km · ${r.ascentM.toFixed(0)} m ascent`,
        r.flat ? 'FLAT — cost does not grow' : 'DEGRADING — cost grows with table size',
      ]);
    } catch (e) {
      setBench([`failed: ${String(e)}`]);
    }
    setBenching(false);
  };

  if (!__DEV__ && process.env.EXPO_PUBLIC_TRACK_PROBE !== '1') return null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.head}>DEV · background location probe</Text>
      <Text style={styles.state}>
        task {running === null ? 'unknown' : running ? 'RUNNING' : 'stopped'} · notifications {notif}
      </Text>
      <View style={styles.row}>
        <Pressable onPress={start} style={styles.btn} accessibilityRole="button">
          <Text style={styles.btnText}>Start</Text>
        </Pressable>
        <Pressable onPress={stop} style={styles.btn} accessibilityRole="button">
          <Text style={styles.btnText}>Stop</Text>
        </Pressable>
      </View>
      {note ? <Text style={styles.note}>{note}</Text> : null}

      <Pressable
        onPress={runBench}
        disabled={benching}
        accessibilityRole="button"
        style={[styles.btn, benching && styles.btnBusy]}>
        <Text style={styles.btnText}>
          {benching ? 'Benchmarking…' : 'Storage benchmark (wipes tracks)'}
        </Text>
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
  state: { fontFamily: fonts.regular, fontSize: 12, color: c.tsec },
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
  btnText: { fontFamily: fonts.semibold, fontSize: 14, color: c.tprim },
  btnBusy: { opacity: 0.5 },
  note: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.tmut },
}));
