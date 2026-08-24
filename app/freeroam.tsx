/**
 * The record screen — map and numbers on screen together.
 *
 * A root Stack route rather than a tab, reached from Trips. Two consequences are
 * deliberate. The map gets the whole screen with no tab bar over it, and leaving is
 * an explicit down-arrow rather than a back gesture: `gestureEnabled: false` is set
 * on the route in `app/_layout.tsx`, because an accidental edge swipe must never be
 * able to dismiss a running recording.
 *
 * Map AND stats, never one or the other. Strava rebuilt its record screen in 2025
 * specifically because forcing that switch was its top complaint, and a hiker
 * checking distance at a junction should not have to give up the map to do it.
 *
 * The sheet ships two heights for now. `full` was specced to hold settings —
 * auto-pause, audio cues, power profiles, 留守人 — and every one of those is out of
 * scope for this build, so there is nothing behind that snap. `DraggableSheet` still
 * takes three states, so the tier drops in later without rework.
 */
import { Camera, MapView, UserLocation, UserTrackingMode } from '@rnmapbox/maps';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import {
  Attribution,
  FLY_MS,
  FOLLOW_ZOOM,
  ReliefLayer,
  TERRAIN_PITCH,
  Terrain3D,
  useUserLocation,
} from '@/components/map';
import { GpsHalo } from '@/components/record/GpsHalo';
import { LiveTrackLayer } from '@/components/record/LiveTrackLayer';
import { PrimaryStat, StatGrid, formatDistance } from '@/components/record/RecordStats';
import { HoldButton } from '@/components/trip/HoldButton';
import { DraggableSheet, type SheetState } from '@/components/ui/DraggableSheet';
import { MapControls, nextFollowMode, type FollowMode } from '@/components/ui/MapControls';
import { useToast } from '@/components/ui/Toast';
import { useStrings } from '@/i18n';
import { useMapStyle } from '@/hooks/use-map-style';
import { useTrackRecorder } from '@/lib/tracking/useTrackRecorder';
import { makeStyles, useColors, useTheme } from '@/state/ThemeContext';
import { radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

/**
 * Peek heights, measured against what has to fit rather than guessed.
 *
 * grabber 28 + primary stat 42 + its label 16 + gap 12 + control row 56 + padding 16,
 * plus the bottom inset. The first version used the sheet's 112pt default and clipped
 * the Start button clean off the bottom of the screen.
 */
const PEEK_IDLE = 196;
/** Recording puts pause and finish in a row, so it needs no more height than idle. */
const PEEK_LIVE = 196;
/** An optional line ("Finding you…") must not push the control toward the edge. */
const PEEK_HINT = 30;


export default function FreeroamScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const styles = useStyles();
  const s = useStrings();
  const toast = useToast();
  const mapStyle = useMapStyle();
  const { scheme, terrain, basemap, setBasemap, pitch3d } = useTheme();

  const [height, setHeight] = useState(0);
  const [sheetState, setSheetState] = useState<SheetState>('peek');

  const rec = useTrackRecorder({
    notificationTitle: s.record.notificationTitle,
    notificationBody: s.record.notificationBody,
  });

  const recording = rec.state.phase === 'recording';
  const paused = rec.state.phase === 'paused';
  const live = recording || paused;
  // A session the app was killed during. Start must NOT be offered here, or pressing
  // it opens a second session alongside one that is still open.
  const recovering = rec.state.phase === 'recovering';

  // Which session's line to draw. Includes 'summary' so a finished track stays on
  // screen; 'stopping' too, so it does not blink during the save.
  const drawnSessionId =
    rec.state.phase === 'recording' ||
    rec.state.phase === 'paused' ||
    rec.state.phase === 'stopping' ||
    rec.state.phase === 'summary'
      ? rec.state.sessionId
      : null;

  /**
   * One GPS consumer at a time. Once the background task is running it feeds both the
   * stored track and the puck, so the foreground watch is redundant — and two
   * consumers is double the drain for the same fixes on a multi-day trip.
   */
  const { position, accuracyMeters, permission, requestPermission } = useUserLocation({
    request: false,
    enabled: !live,
  });

  // Elapsed is wall-clock and the session row does not store it, so it ticks here.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [live]);

  const startedAt = rec.stats?.started_at ?? null;
  const elapsedMs = startedAt ? Math.max(0, (rec.stats?.ended_at ?? now) - startedAt) : 0;

  /**
   * Best known position: the recorder's own last point while a session is running,
   * otherwise the foreground watch.
   *
   * Memoised because the locate callback closes over it, and a fresh array identity on
   * every render would rebuild that callback every render too.
   */
  const lastFix = useMemo<[number, number] | null>(
    () =>
      rec.stats?.last_lat != null && rec.stats?.last_lng != null
        ? [rec.stats.last_lng, rec.stats.last_lat]
        : position,
    [rec.stats?.last_lat, rec.stats?.last_lng, position],
  );

  const cameraRef = useRef<Camera>(null);
  const [follow, setFollow] = useState<FollowMode>('off');

  /**
   * Engage, or advance to heading-up if already engaged.
   *
   * The fly happens first and tracking arms after it — see FLY_MS. Re-pressing while
   * already locked on skips the fly entirely: the camera is by definition already there,
   * and a 600ms animation to where you are is a flinch, not feedback.
   */
  const onFollowPress = useCallback(() => {
    if (!lastFix) {
      toast(s.map.noFix);
      return;
    }
    const next = nextFollowMode(follow);
    if (follow === 'off') {
      cameraRef.current?.setCamera({
        centerCoordinate: lastFix,
        zoomLevel: FOLLOW_ZOOM,
        animationDuration: FLY_MS,
      });
      setTimeout(() => setFollow(next), FLY_MS + 60);
      return;
    }
    setFollow(next);
  }, [follow, lastFix, toast, s.map.noFix]);

  const onBasemapPress = useCallback(() => {
    const next = basemap === 'satellite' ? 'terrain' : 'satellite';
    setBasemap(next);
    // Named out loud, because the icon alone does not say which of the two you landed on
    // to someone who has not learned the pair yet.
    toast(next === 'satellite' ? s.map.satelliteOn : s.map.terrainOn);
  }, [basemap, setBasemap, toast, s.map.satelliteOn, s.map.terrainOn]);

  const onStart = async () => {
    const outcome = await rec.start();
    if (!outcome.ok) {
      toast(s.record.noPermission);
      return;
    }
    if (outcome.screenOnOnly) toast(s.record.screenOnBody);
    else if (outcome.silent) toast(s.record.notificationTitle);
  };

  const onFinish = async () => {
    const id = await rec.finish();
    if (id) toast(s.record.savedToast);
    // Half, not peek: the summary's figures and the way to the saved track both live
    // above the fold at this height.
    setSheetState('half');
  };

  /**
   * The track just saved, if there is one.
   *
   * Finishing deliberately does NOT navigate. Strava lands you on an activity page
   * because its record screen has no map worth staying on; ours does, and the line is
   * now kept on screen through 'summary' precisely so the first thing you see after a
   * walk is the walk. Pushing a near-identical screen over it would mount a second map
   * to show the same geometry. So the destination is offered, not forced.
   */
  const savedSessionId = rec.state.phase === 'summary' ? rec.state.sessionId : null;

  // Hoisted because the peek height has to account for it, not just render it.
  const showHint = !!permission?.granted && !position && !live && !recovering;

  /**
   * Tilt after the map exists, not as a prop.
   *
   * Two ways to get this wrong, and this screen hit both. A loose `pitch` prop is folded
   * into a CameraStop carrying *only* pitch — no centre, no zoom — and the native side
   * fills the gaps from nothing, which opened the map on the equator at the right
   * longitude. Keying the Camera to remount instead was worse: `defaultSettings` is the
   * camera for when the *map* first loads, so remounting after that applied neither the
   * pitch nor the position.
   *
   * So pitch ships twice: inside `defaultSettings`, which is a complete stop and is
   * correct at first load, and through the ref afterwards, where a partial stop updates
   * the live camera without disturbing where the user has panned to.
   */
  useEffect(() => {
    cameraRef.current?.setCamera({
      pitch: pitch3d === 'on' ? TERRAIN_PITCH : 0,
      animationDuration: 400,
    });
  }, [pitch3d]);

  const onLayout = (e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height);

  return (
    <View style={styles.screen} onLayout={onLayout}>
      <MapView
        style={StyleSheet.absoluteFill}
        styleURL={mapStyle}
        attributionEnabled={false}
        logoEnabled={false}
        compassEnabled={false}
        // rnmapbox draws a scale bar by default and MapLibre did not. Off for the same
        // reason the logo and attribution badge are: this screen renders its own credit
        // and its own chrome. It also defaults to miles, which is wrong everywhere Talan
        // operates.
        scaleBarEnabled={false}>
        <Camera
          ref={cameraRef}
          defaultSettings={{
            ...(lastFix
              ? { centerCoordinate: lastFix, zoomLevel: 15 }
              : { centerCoordinate: [120.957, 23.47] as [number, number], zoomLevel: 8 }),
            pitch: pitch3d === 'on' ? TERRAIN_PITCH : 0,
          }}
          // Driven entirely by the button. Compass mode rotates the map and is never
          // reached without two deliberate presses — see MapControls for why the app
          // does not rotate the map on its own.
          followUserLocation={follow !== 'off'}
          // Undefined while not following, not merely unused. Passing a mode with
          // `followUserLocation={false}` still arms the native follow machinery, and with
          // no fix to follow it dragged the camera off `defaultSettings` — the map opened
          // on the equator at the right longitude instead of on Taiwan.
          followUserMode={
            follow === 'off'
              ? undefined
              : follow === 'heading'
                ? UserTrackingMode.FollowWithHeading
                : UserTrackingMode.Follow
          }
          // The map is the authority on whether it is still locked on. The native
          // location component releases tracking itself as soon as a gesture moves the
          // camera and reports it here; without this the button would keep claiming to
          // follow while the map sat where the user dragged it.
          onUserTrackingModeChange={(e) => {
            if (!e.nativeEvent.payload.followUserLocation) setFollow('off');
          }}
        />
        {/* Relief under the landcover, contours over it — ReliefLayer picks its own
            anchors per theme, because the light and dark styles do not share layer ids
            and a wrong beforeId is dropped in silence. Off when the user turned terrain
            off in Profile. */}
        {/* Elevation before the rasters: the terrain drapes whatever is drawn on it, so
            the ground layers need something to drape onto. */}
        {pitch3d === 'on' ? <Terrain3D /> : null}
        {terrain === 'on' ? (
          <ReliefLayer dark={scheme === 'dark'} satellite={basemap === 'satellite'} />
        ) : null}
        {/* 'summary' included deliberately. Finishing used to unmount this, so the
            track vanished at the exact moment the user wanted to look at it. */}
        {drawnSessionId ? (
          <LiveTrackLayer sessionId={drawnSessionId} live={live} />
        ) : null}
        {/* Only from the foreground watch, which is disabled while recording — the
            halo would otherwise sit frozen at the last pre-recording fix. */}
        <GpsHalo center={position} accuracyMeters={accuracyMeters} />
        {permission?.granted ? <UserLocation animated /> : null}
      </MapView>

      {/* Exit is a button, never a gesture — see the header note. */}
      <Pressable
        onPress={() => router.back()}
        accessibilityRole="button"
        accessibilityLabel={s.common.close}
        style={[styles.exit, { top: insets.top + 8 }]}>
        <Icon name="back" size={20} color={c.tprim} />
      </Pressable>

      <DraggableSheet
        state={sheetState}
        onChange={setSheetState}
        height={height}
        peekVisible={
          (live ? PEEK_LIVE : PEEK_IDLE) +
          (showHint ? PEEK_HINT : 0) +
          (recovering ? PEEK_HINT : 0)
        }
        /* Both ride the sheet's top edge: credit bottom-left, controls bottom-right.
           The credit used to be pinned to the peek height, which was right until Finish
           opened the sheet to half and printed it across the summary's own figures. Top
           of the screen is not an option for either — three lines of credit land under
           the back button, and a locate button up there is nowhere any thumb goes. */
        aboveSheet={
          <>
            <Attribution />
            <MapControls
              follow={follow}
              onFollowPress={onFollowPress}
              basemap={basemap}
              onBasemapPress={onBasemapPress}
              canLocate={!!permission?.granted}
            />
          </>
        }
        grabberLabel={s.record.title}>
        <View style={styles.sheetBody}>
          {!permission?.granted && !live ? (
            // "0 m" is not information when there is no fix to measure with.
            <Text style={styles.blocked}>{s.record.noPermission}</Text>
          ) : sheetState === 'peek' ? (
            <PrimaryStat session={rec.stats} elapsedMs={elapsedMs} />
          ) : (
            <StatGrid session={rec.stats} elapsedMs={elapsedMs} />
          )}

          {showHint ? <Text style={styles.hint}>{s.record.acquiring}</Text> : null}

          {rec.screenOnOnly && live ? (
            <Text style={styles.warn}>{s.record.screenOnTitle}</Text>
          ) : null}

          <View style={[styles.controls, { paddingBottom: insets.bottom + 16 }]}>
            {recovering ? (
              // Phase 5 gives this its own sheet with the age and distance spelled
              // out. Inline for now, because the alternative is showing Start and
              // silently orphaning the unfinished track.
              <>
                <Text style={styles.hint}>{s.record.recoverTitle}</Text>
                <View style={styles.controlRow}>
                  <Pressable
                    onPress={() => void rec.resumeRecovered()}
                    accessibilityRole="button"
                    style={styles.secondary}>
                    <Text style={styles.secondaryText}>{s.record.recoverResume}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void rec.closeRecovered(true)}
                    accessibilityRole="button"
                    style={styles.secondary}>
                    <Text style={styles.secondaryText}>{s.record.recoverSave}</Text>
                  </Pressable>
                </View>
                {/* The third option the brief asked for, and the one that was missing:
                    without it, a recovered track you do not want has to be saved and then
                    deleted from the Tracks tab. Some recoveries are a phone that spent an
                    hour in a bag — offering only "keep it" makes the app argue with you
                    about your own data.

                    Muted rather than danger-coloured. It is a legitimate choice among
                    three, not a destructive escape hatch, and it sits on its own row so
                    it is never the button your thumb lands on by accident. */}
                <Pressable
                  onPress={() => void rec.closeRecovered(false)}
                  accessibilityRole="button"
                  style={styles.recoverDiscard}>
                  <Text style={styles.recoverDiscardText}>{s.record.recoverDiscard}</Text>
                </Pressable>
              </>
            ) : !live ? (
              <Pressable
                onPress={permission?.granted ? onStart : () => void requestPermission()}
                accessibilityRole="button"
                style={styles.start}>
                <View style={styles.dot} />
                <Text style={styles.startText}>{s.record.start}</Text>
              </Pressable>
            ) : (
              <View style={styles.controlRow}>
                <Pressable
                  onPress={() => (paused ? void rec.resume() : void rec.pause())}
                  accessibilityRole="button"
                  style={styles.secondary}>
                  <Text style={styles.secondaryText}>
                    {paused ? s.record.resume : s.record.pause}
                  </Text>
                </Pressable>
                {/* Hold, not tap. A tap-to-stop beside a tap-to-pause loses tracks
                    when hands are cold and the screen is wet. */}
                <HoldButton
                  label={s.record.finish}
                  hint={s.record.finishHint}
                  onComplete={() => void onFinish()}
                  style={styles.finish}
                />
              </View>
            )}
          </View>

          {savedSessionId ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summary}>
                {formatDistance(rec.stats?.distance_m ?? 0)} · {s.record.savedToast}
              </Text>
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/track/[id]', params: { id: savedSessionId } })
                }
                accessibilityRole="button"
                style={styles.viewTrack}>
                <Text style={styles.viewTrackText}>{s.record.viewTrack}</Text>
                <Icon name="chevronRight" size={15} color={c.acc} />
              </Pressable>
            </View>
          ) : null}
        </View>
      </DraggableSheet>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },

  exit: {
    position: 'absolute',
    left: 16,
    zIndex: 6,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tint(c.raised, 0.92),
    borderWidth: 1,
    borderColor: c.line,
  },

  sheetBody: { gap: 12 },
  hint: { ...type.caption, color: c.tmut, paddingHorizontal: 20 },
  blocked: { ...type.body, color: c.tsec, paddingHorizontal: 20, paddingTop: 6 },
  warn: { ...type.caption, color: c.warning, paddingHorizontal: 20 },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  summary: { ...type.caption, color: c.tsec, paddingHorizontal: 20 },
  viewTrack: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 20 },
  viewTrackText: { ...type.captionMedium, color: c.acc },

  controls: { paddingHorizontal: 20, gap: 10 },
  start: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 54,
    borderRadius: radius.pill,
    backgroundColor: c.acc,
  },
  startText: { ...type.bodySemibold, color: c.accInk },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: c.accInk },

  controlRow: { flexDirection: 'row', alignItems: 'stretch', gap: 10 },
  secondary: {
    flex: 1,
    minHeight: 56,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.card,
  },
  secondaryText: { ...type.bodySemibold, color: c.tprim },

  recoverDiscard: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  recoverDiscardText: { ...type.caption, color: c.tmut },
  // flex 2 against the pause button's 1: finishing is the bigger commitment and
  // deserves the bigger target, and HoldButton's own minHeight is 56.
  finish: { flex: 2, marginTop: 0 },
}));
