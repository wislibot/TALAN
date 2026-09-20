/**
 * The recording state machine.
 *
 * Scope note: `FREEROAM_RECORDING_FLOW.md` §2 describes the whole screen's machine,
 * including `mapReady` / `acquiring` / `located`. Those are localization states and
 * `useUserLocation` already owns them, permission ladder included. Duplicating them
 * here would give the screen two sources of truth for whether there is a fix, so
 * this hook owns only the half that is genuinely about recording: arming, recording,
 * paused, stopping, summary, recovering. The screen composes the two.
 *
 * Everything the UI reads comes from SQLite, polled at 1 Hz. Not a change listener:
 * SQLite change hooks are per-connection, and the writer is in a different JS
 * context, so a listener here would never fire for the task's writes.
 */
import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { Activity } from './activity';
import { TRACK_TASK, UI_POLL_MS } from './constants';
import {
  createSession,
  finishSession,
  getOpenSession,
  getSessionStats,
  markServiceStarted,
  setSessionStatus,
  type TrackSession,
} from './db';
import { requestNotificationPermission } from './notifications';
import { recordingOptions } from './options';

export type RecorderPhase =
  | { phase: 'idle' }
  /** A permission gate is open in front of the user. */
  | { phase: 'arming'; gate: 'foreground' | 'background' | 'notification' }
  | { phase: 'recording'; sessionId: string }
  | { phase: 'paused'; sessionId: string }
  | { phase: 'stopping'; sessionId: string }
  | { phase: 'summary'; sessionId: string }
  /** A session survived an app kill. Phase 5's sheet decides what happens to it. */
  | { phase: 'recovering'; session: TrackSession };

export type StartOutcome =
  | { ok: true; screenOnOnly: boolean; silent: boolean }
  | { ok: false; blockedBy: 'foreground'; canAskAgain: boolean };

export interface TrackRecorder {
  state: RecorderPhase;
  /** The session row, refreshed at 1 Hz while the screen is focused. */
  stats: TrackSession | null;
  /** True when background was declined: recording dies when the screen locks. */
  screenOnOnly: boolean;
  /** True when the notification permission was declined: recording is invisible. */
  silent: boolean;
  start: (referenceTrackId?: string | null, activity?: Activity | null) => Promise<StartOutcome>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  finish: () => Promise<string | null>;
  discard: () => Promise<void>;
  /** Adopt a recovered session and keep appending to it. */
  resumeRecovered: () => Promise<void>;
  /** Close a recovered session without resuming it. */
  closeRecovered: (keep: boolean) => Promise<void>;
  dismissSummary: () => void;
}

/** Never start a second service: it would deliver every fix twice. */
async function ensureServiceStopped(): Promise<void> {
  if (await Location.hasStartedLocationUpdatesAsync(TRACK_TASK)) {
    await Location.stopLocationUpdatesAsync(TRACK_TASK);
  }
}

/**
 * Start the service if it is not running, and stamp when it did.
 *
 * Every path that begins recording comes through here — a fresh start, a resume, a crash
 * recovery — so this is where the warm-up clock is reset, once. Only inside the branch
 * that really starts: a service that outlived the UI still has a warm lock, and resetting
 * then would throw away fifteen seconds of good fixes.
 */
async function ensureServiceStarted(sessionId: string, title: string, body: string): Promise<void> {
  if (!(await Location.hasStartedLocationUpdatesAsync(TRACK_TASK))) {
    await markServiceStarted(sessionId, Date.now());
    await Location.startLocationUpdatesAsync(TRACK_TASK, recordingOptions(title, body));
  }
}

export interface RecorderCopy {
  notificationTitle: string;
  notificationBody: string;
}

export function useTrackRecorder(copy: RecorderCopy): TrackRecorder {
  const [state, setState] = useState<RecorderPhase>({ phase: 'idle' });
  const [stats, setStats] = useState<TrackSession | null>(null);
  const [screenOnOnly, setScreenOnOnly] = useState(false);
  const [silent, setSilent] = useState(false);

  // The poll reads this rather than closing over `state`, so a session that starts
  // between ticks is picked up without re-arming the interval.
  const activeId = useRef<string | null>(null);

  /**
   * Adopt whatever session is already open, and decide which kind of "already open"
   * it is.
   *
   * An open row alone is ambiguous. It means either the screen was left and came
   * back — the service is still running and the track is still growing — or the app
   * was killed mid-recording, which Expo's docs say stops background location with
   * no restart. `hasStartedLocationUpdatesAsync` separates them, and they need
   * opposite handling: the first should resume silently, because asking "recover
   * this?" about a recording that never stopped is nonsense; the second must ask,
   * because the user has to choose what happens to a track with a hole in it.
   *
   * Without this the screen showed Start again on return, and pressing it opened a
   * SECOND session while the first stayed open forever.
   */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const open = await getOpenSession().catch(() => null);
      if (cancelled || !open) return;

      const serviceAlive = await Location.hasStartedLocationUpdatesAsync(TRACK_TASK).catch(
        () => false,
      );
      if (cancelled) return;

      setStats(open);
      if (serviceAlive) {
        activeId.current = open.id;
        setState(
          open.status === 'paused'
            ? { phase: 'paused', sessionId: open.id }
            : { phase: 'recording', sessionId: open.id },
        );
      } else {
        setState({ phase: 'recovering', session: open });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 1 Hz while focused. Unfocused, it stops: the task keeps writing regardless, and
  // polling a screen nobody is looking at is battery spent for nothing.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      const tick = async () => {
        const id = activeId.current;
        if (!id) return;
        const row = await getSessionStats(id).catch(() => null);
        if (alive && row) setStats(row);
      };
      void tick();
      const timer = setInterval(tick, UI_POLL_MS);
      return () => {
        alive = false;
        clearInterval(timer);
      };
    }, []),
  );

  const start = useCallback<TrackRecorder['start']>(
    async (referenceTrackId = null, activity = null) => {
      setState({ phase: 'arming', gate: 'foreground' });
      const fg = await Location.requestForegroundPermissionsAsync();
      if (!fg.granted) {
        setState({ phase: 'idle' });
        return { ok: false, blockedBy: 'foreground', canAskAgain: fg.canAskAgain };
      }

      // Asked here, not at app open. "Always" requested cold with no visible reason
      // is the denial that costs, and on iOS it is only reversible in Settings.
      setState({ phase: 'arming', gate: 'background' });
      const bg = await Location.requestBackgroundPermissionsAsync().catch(() => null);
      const screenOnly = !bg?.granted;
      setScreenOnOnly(screenOnly);

      setState({ phase: 'arming', gate: 'notification' });
      const notif = await requestNotificationPermission();
      const isSilent = notif !== 'granted' && notif !== 'not-required';
      setSilent(isSilent);

      const startedAt = Date.now();
      const sessionId = `trk-${startedAt}`;
      await createSession(sessionId, startedAt, referenceTrackId, activity);
      await ensureServiceStarted(sessionId, copy.notificationTitle, copy.notificationBody);

      activeId.current = sessionId;
      setState({ phase: 'recording', sessionId });
      setStats(await getSessionStats(sessionId));
      return { ok: true, screenOnOnly: screenOnly, silent: isSilent };
    },
    [copy.notificationTitle, copy.notificationBody],
  );

  /**
   * Pause stops the service rather than leaving it running with the task ignoring
   * batches.
   *
   * Two reasons, and the second is the one that matters. Battery: a paused recording
   * has no business holding GNSS. Honesty: the notification says "recording your
   * track", and leaving it up while nothing is being recorded makes the one piece of
   * chrome that tells a hiker what their phone is doing into a lie. The gap this
   * leaves in the line is real and should be visible.
   */
  const pause = useCallback(async () => {
    const id = activeId.current;
    if (!id) return;
    await ensureServiceStopped();
    await setSessionStatus(id, 'paused');
    setState({ phase: 'paused', sessionId: id });
    setStats(await getSessionStats(id));
  }, []);

  const resume = useCallback(async () => {
    const id = activeId.current;
    if (!id) return;
    await setSessionStatus(id, 'recording');
    await ensureServiceStarted(id, copy.notificationTitle, copy.notificationBody);
    setState({ phase: 'recording', sessionId: id });
  }, [copy.notificationTitle, copy.notificationBody]);

  const finish = useCallback(async () => {
    const id = activeId.current;
    if (!id) return null;
    setState({ phase: 'stopping', sessionId: id });
    await ensureServiceStopped();
    await finishSession(id, 'saved');
    setStats(await getSessionStats(id));
    activeId.current = null;
    setState({ phase: 'summary', sessionId: id });
    return id;
  }, []);

  const discard = useCallback(async () => {
    const id = activeId.current;
    if (!id) return;
    await ensureServiceStopped();
    await finishSession(id, 'discarded');
    activeId.current = null;
    setStats(null);
    setState({ phase: 'idle' });
  }, []);

  const resumeRecovered = useCallback(async () => {
    if (state.phase !== 'recovering') return;
    const id = state.session.id;
    // The service can outlive the UI, so this must not blindly start a second one —
    // that would append every fix twice for the rest of the hike.
    await setSessionStatus(id, 'recording');
    await ensureServiceStarted(id, copy.notificationTitle, copy.notificationBody);
    activeId.current = id;
    setState({ phase: 'recording', sessionId: id });
    setStats(await getSessionStats(id));
  }, [state, copy.notificationTitle, copy.notificationBody]);

  const closeRecovered = useCallback(
    async (keep: boolean) => {
      if (state.phase !== 'recovering') return;
      const id = state.session.id;
      await ensureServiceStopped();
      await finishSession(id, keep ? 'saved' : 'discarded');
      activeId.current = null;
      if (keep) {
        setStats(await getSessionStats(id));
        setState({ phase: 'summary', sessionId: id });
      } else {
        setStats(null);
        setState({ phase: 'idle' });
      }
    },
    [state],
  );

  const dismissSummary = useCallback(() => {
    setState({ phase: 'idle' });
    setStats(null);
  }, []);

  return {
    state,
    stats,
    screenOnOnly,
    silent,
    start,
    pause,
    resume,
    finish,
    discard,
    resumeRecovered,
    closeRecovered,
    dismissSummary,
  };
}
