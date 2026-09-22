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
 * The sheet has two snaps, and the open one is as tall as what is inside it.
 *
 * It used to have three. `full` was a fixed 97% of the screen reserved for settings —
 * auto-pause, audio cues, power profiles, 留守人 — none of which were built, so expanding
 * traded the map for about 400dp of empty background and showed the same six stats that
 * `half` already showed. An empty tier is worse than no tier: on a safety app it costs the
 * primary instrument at a junction and keeps Mapbox drawing a frame nobody is looking at.
 *
 * So the sheet now measures its children and opens to exactly that. What it opens to is
 * chosen to answer a different question from `peek` rather than the same one at a larger
 * size: peek says how far and how long, expanded says what the ground has done, where you
 * are, and whether the recording is healthy.
 */
import { Camera, MapView, UserLocation, UserTrackingMode } from '@rnmapbox/maps';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import {
  Attribution,
  FLY_MS,
  FOLLOW_ZOOM,
  ReliefLayer,
  TERRAIN_PITCH,
  Terrain3D,
  boundsOf,
  getCachedFix,
  SavedRouteLayer,
  useUserLocation,
  type LngLat,
} from '@/components/map';
import { GpsHalo } from '@/components/record/GpsHalo';
import { LiveTrackLayer } from '@/components/record/LiveTrackLayer';
import { getSavedRoutes, type SavedRoute } from '@/lib/feed';
import { PositionRow, PrimaryStat, StatGrid, formatDistance } from '@/components/record/RecordStats';
import { TrackProfileCard } from '@/components/record/TrackProfileCard';
import { HoldButton } from '@/components/trip/HoldButton';
import { DraggableSheet, type SheetState } from '@/components/ui/DraggableSheet';
import { ACTIVITIES, type Activity } from '@/lib/tracking/activity';
import { degradedPct, getSessionExtent } from '@/lib/tracking/db';
import { MapControls, nextFollowMode, type FollowMode } from '@/components/ui/MapControls';
import { useToast } from '@/components/ui/Toast';
import { useLanguage, useStrings } from '@/i18n';
import type { Strings } from '@/i18n/strings';
import { useMapLabelLocale } from '@/hooks/use-map-label-locale';
import { useMapStyle } from '@/hooks/use-map-style';
import { useTrackRecorder } from '@/lib/tracking/useTrackRecorder';
import { ACTIVITY_KEY, readPreference, writePreference } from '@/state/preferences';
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
const PEEK_LIVE = 196;
/**
 * Idle adds the activity chips above Start: chip 44 + the controls column's own gap 10.
 *
 * Not folded into one number, because that is how it was missed the first time. The
 * chips shipped with the peek left at 196, and Start — the only button on the screen —
 * sat half off the bottom edge until a device screenshot showed it.
 */
const PEEK_IDLE = PEEK_LIVE + 44 + 10;
/** An optional line ("Finding you…") must not push the control toward the edge. */
const PEEK_HINT = 30;

/**
 * Extra map, as a share of the route's own height, left below a framed route.
 *
 * The stats sheet stands on the lower part of the screen, so a route fitted to the whole
 * map is half hidden behind it. Growing the box southward lifts the line into the band
 * above the sheet: with a growth of k the route's southern edge lands at
 * `1 - k / (1.18 + k)` of the way down the screen, so 1.2 puts it at 0.50 — exactly on the
 * sheet's edge, which is where it was measured sitting on the device. 1.5 gives 0.44,
 * clearing the sheet by about a tenth of the screen.
 *
 * A knob, not a derivation: the sheet's resting height comes from its own content, so this
 * wants re-measuring rather than re-deriving if that content changes.
 */
const SHEET_SHARE = 1.5;


/**
 * How long the saved-confirmation stays before the summary replaces it.
 *
 * Long enough to read "Track saved" and see the distance, short enough that it
 * does not feel like the app is deciding what to do next. `replace`, not `push`:
 * a back gesture from the summary belongs on Trips, not on a finished recorder.
 */
const SUMMARY_DELAY_MS = 900;

/**
 * Chip labels, by type. A lookup rather than four ternaries, and a function of `s` rather
 * than a frozen map so it re-reads when the language changes.
 */
const ACTIVITY_LABELS: Record<Activity, (s: Strings) => string> = {
  hike: (s) => s.record.activityHike,
  walk: (s) => s.record.activityWalk,
  run: (s) => s.record.activityRun,
  ride: (s) => s.record.activityRide,
};

export default function FreeroamScreen() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const styles = useStyles();
  const s = useStrings();
  const { lang } = useLanguage();
  const toast = useToast();
  const mapStyle = useMapStyle();
  const labelLocale = useMapLabelLocale();
  const { scheme, terrain, basemap, setBasemap, pitch3d } = useTheme();

  const [height, setHeight] = useState(0);
  const [sheetState, setSheetState] = useState<SheetState>('peek');
  /**
   * Height of the sheet's own children, so the sheet can open to exactly that.
   *
   * Recorded only while expanded: measuring at `peek` would capture the short layout and
   * then open to it, which collapses the sheet onto itself.
   */
  const [contentH, setContentH] = useState<number | undefined>(undefined);
  const [degraded, setDegraded] = useState(0);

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
  const { position, lastKnown, accuracyMeters, permission, requestPermission } = useUserLocation({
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
        : (position ?? lastKnown),
    [rec.stats?.last_lat, rec.stats?.last_lng, position, lastKnown],
  );

  const cameraRef = useRef<Camera>(null);
  const [follow, setFollow] = useState<FollowMode>('off');

  /**
   * A route this walk is following, if any.
   *
   * Chosen before starting and then fixed for the session — its id goes into
   * `track_sessions.reference_track_id`, which has existed since the recorder was built
   * and has never been given a value by anything. Swapping it mid-recording would make
   * that column a lie about the walk it describes.
   */
  const [followRoute, setFollowRoute] = useState<SavedRoute | null>(null);
  const [routes, setRoutes] = useState<SavedRoute[]>([]);
  const [picking, setPicking] = useState(false);

  /**
   * What this recording is. Read back synchronously and defaulted to the last one used,
   * because most people do the same thing most weeks — that turns a required tap into an
   * optional one, and the chips are already showing the right answer when the sheet opens.
   *
   * It reaches `createSession` and stops there. The recorder's sampling, the jitter gate
   * and the ascent hysteresis are NOT keyed off it: tuning the instrument to what somebody
   * said they were doing is how a mislabelled walk becomes a mis-measured one.
   */
  const [activity, setActivityState] = useState<Activity>(() =>
    readPreference(ACTIVITY_KEY, ACTIVITIES, 'hike'),
  );
  const setActivity = useCallback((next: Activity) => {
    setActivityState(next);
    writePreference(ACTIVITY_KEY, next);
  }, []);

  // Read once on mount rather than when the picker opens: it is a handful of rows, and
  // the button should already know whether it has anything to offer.
  useEffect(() => {
    let alive = true;
    void getSavedRoutes().then((r) => {
      if (alive) setRoutes(r);
    });
    return () => {
      alive = false;
    };
  }, []);

  /**
   * Engage, or advance to heading-up if already engaged.
   *
   * The fly happens first and tracking arms after it — see FLY_MS. Re-pressing while
   * already locked on skips the fly entirely: the camera is by definition already there,
   * and a 600ms animation to where you are is a flinch, not feedback.
   */
  /**
   * Point the camera at a route the moment it is chosen.
   *
   * Without this the map stays wherever it was — usually the whole-island default, where
   * a 2 km line is a few pixels wide. Choosing a route to follow and being shown no route
   * reads as the feature having silently failed, and the person's next move is to press
   * the button again.
   *
   * `bounds` rather than a centre and a zoom: the framing has to hold for a 700 m stroll
   * and a 40 km ridge traverse, and only the bounding box knows which it is being given.
   */
  const frameRoute = useCallback((r: SavedRoute) => {
    const b = boundsOf(r.coords);
    if (!b) return;
    const [east, north] = b.ne;
    const [west, south] = b.sw;

    /**
     * The box is grown rather than padded.
     *
     * Both of rnmapbox's padding routes were tried on the device first: the one nested in
     * `bounds` is kept only for backwards compatibility and is ignored here, and the root
     * `padding` moved the camera without changing the fit. Either way the route landed
     * half under the sheet.
     *
     * Growing the box needs nothing from the library beyond the fit it already does. The
     * sheet covers the lower part of the screen, so the extra room goes on the south side
     * — that lifts the whole route into the band the user can actually see — and a even
     * margin goes on the rest so the line is not welded to an edge.
     *
     * MIN_SPAN keeps a route that runs dead straight east-west from collapsing to a zero
     * height box, which fits at maximum zoom and shows a street corner.
     */
    const MIN_SPAN = 0.002; // ~220 m, so a straight line still gets a sane zoom
    const latSpan = Math.max(north - south, MIN_SPAN);
    const lngSpan = Math.max(east - west, MIN_SPAN);

    cameraRef.current?.setCamera({
      bounds: {
        ne: [east + lngSpan * 0.12, north + latSpan * 0.18] as LngLat,
        sw: [west - lngSpan * 0.12, south - latSpan * SHEET_SHARE] as LngLat,
      },
      animationDuration: 700,
    });
    // Whatever the camera was doing for the user is over — it is looking at the route now.
    setFollow('off');
  }, []);

  const onFollowPress = useCallback(async () => {
    // Last resort: the OS's own cached fix. Reached when a recording was started before
    // this app ever saw a position of its own, so there is nothing to remember — and it
    // is the one source that still answers while the background task owns the receiver.
    const fix = lastFix ?? (await getCachedFix());
    if (!fix) {
      toast(s.map.noFix);
      return;
    }
    const next = nextFollowMode(follow);
    if (follow === 'off') {
      cameraRef.current?.setCamera({
        centerCoordinate: fix,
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
    // The parameter has been on `start()` since the recorder was written and no caller
    // ever supplied one. This is it.
    const outcome = await rec.start(followRoute?.id ?? null, activity);
    if (!outcome.ok) {
      toast(s.record.noPermission);
      return;
    }
    if (outcome.screenOnOnly) toast(s.record.screenOnBody);
    else if (outcome.silent) toast(s.record.notificationTitle);
  };

  const onFinish = async () => {
    const id = await rec.finish();
    if (!id) {
      // Nothing was saved — a session with no usable points. The sheet stays put so the
      // figures explaining why are still on screen.
      setSheetState('half');
      return;
    }
    toast(s.record.savedToast);
    // Half, not peek: the figures are worth a beat before the screen changes under them.
    setSheetState('half');
    // Then the summary, the way Strava and AllTrails both end a recording — the map of
    // where you went is the thing you want immediately, not a link to it. The delay is
    // the toast's own reading time; navigating instantly would swap the screen out from
    // under the confirmation that it saved.
    setTimeout(
      () => router.replace({ pathname: '/track/[id]', params: { id } }),
      SUMMARY_DELAY_MS,
    );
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

  /**
   * Deliberately NOT on the 1 Hz stats poll.
   *
   * `getSessionProfile` samples in SQL across the whole session and `getSessionExtent` scans
   * it; running either every second while recording would put a growing table scan on the
   * battery that has to last the walk. Every 25 accepted points is roughly every couple of
   * minutes on foot, which is faster than an elevation profile visibly changes.
   */
  const refreshKey = Math.floor((rec.stats?.point_count ?? 0) / 25);
  const sessionId = rec.stats?.id ?? null;

  useEffect(() => {
    if (!sessionId || sheetState === 'peek') return;
    let alive = true;
    void getSessionExtent(sessionId)
      .then((e) => {
        if (alive) setDegraded(degradedPct(e));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [sessionId, refreshKey, sheetState]);

  const onLayout = (e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height);

  return (
    <View style={styles.screen} onLayout={onLayout}>
      <MapView
        style={StyleSheet.absoluteFill}
        styleURL={mapStyle}
        localizeLabels={labelLocale}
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
        {/* Before the live track, so the line you are drawing sits on top of the one you
            are following. Outside the session check on purpose: a route picked while
            idle has to be visible while deciding whether to walk it, not only once
            recording has already started. Dashed and muted rather than solid — see
            SavedRouteLayer for why the two must never be confusable. */}
        {followRoute ? (
          <SavedRouteLayer coords={followRoute.coords} id={`follow-${followRoute.id}`} />
        ) : null}
        {drawnSessionId ? <LiveTrackLayer sessionId={drawnSessionId} live={live} /> : null}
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
        contentHeight={contentH}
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
            <Attribution lang={lang} />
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
        <View
          style={styles.sheetBody}
          onLayout={(e) => {
            // Only while expanded — see contentH.
            if (sheetState !== 'peek') setContentH(e.nativeEvent.layout.height);
          }}>
          {!permission?.granted && !live ? (
            // "0 m" is not information when there is no fix to measure with.
            <Text style={styles.blocked}>{s.record.noPermission}</Text>
          ) : sheetState === 'peek' ? (
            <PrimaryStat session={rec.stats} elapsedMs={elapsedMs} live={live} />
          ) : (
            <>
              <StatGrid session={rec.stats} elapsedMs={elapsedMs} />

              {/* The chart this screen never got. `TrackProfileCard` was written for the
                  summary and its own header argues exactly this case — empty space under
                  stats, and a chart rather than chrome to fill it. Mid-walk it answers what
                  the map cannot: whether that was one long pull or three short ones. */}
              {sessionId ? <TrackProfileCard sessionId={sessionId} refreshKey={refreshKey} /> : null}

              {/* The number a rescue dispatcher asks for. */}
              <PositionRow session={rec.stats} />

              {/* The same sentence and the same rounding the summary uses — a safety app
                  that says 3% here and 4% there has lied about its own GPS quality. Said
                  now, while there is still time to step into open sky. */}
              {degraded >= 5 ? (
                <Text style={styles.hint}>{s.track.degradedNote.replace('{n}', String(degraded))}</Text>
              ) : null}
            </>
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
              <>
                {/* Four chips rather than a modal. The list is short, fixed and already
                    showing the answer, so a sheet would add a tap to change nothing.
                    The row is NOT free: it costs 54pt of peek, paid for in PEEK_IDLE. */}
                <View style={styles.activityRow}>
                  {ACTIVITIES.map((a) => (
                    <Pressable
                      key={a}
                      onPress={() => setActivity(a)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: a === activity }}
                      style={[styles.activityChip, a === activity && styles.activityChipOn]}>
                      <Text
                        style={[styles.activityText, a === activity && styles.activityTextOn]}
                        numberOfLines={1}>
                        {ACTIVITY_LABELS[a](s)}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <Pressable
                  onPress={permission?.granted ? onStart : () => void requestPermission()}
                  accessibilityRole="button"
                  style={styles.start}>
                  <View style={styles.dot} />
                  <Text style={styles.startText}>{s.record.start}</Text>
                </Pressable>

                {/* Only when there is something to follow. An empty picker is a button
                    that teaches people the feature does not work. */}
                {routes.length > 0 ? (
                  <Pressable
                    onPress={() => (followRoute ? setFollowRoute(null) : setPicking(true))}
                    accessibilityRole="button"
                    style={styles.followRoute}>
                    <Icon name="compass" size={16} color={followRoute ? c.acc : c.tsec} />
                    <Text
                      style={[styles.followRouteText, followRoute && styles.followRouteTextOn]}
                      numberOfLines={1}>
                      {followRoute
                        ? s.record.followingRoute.replace('{name}', followRoute.name)
                        : s.record.followRoute}
                    </Text>
                    {followRoute ? <Icon name="x" size={15} color={c.tmut} /> : null}
                  </Pressable>
                ) : null}
              </>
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

      {/* A plain list rather than a map picker. The decision here is "which of the walks
          I kept", and their names answer that faster than five thumbnails would. */}
      <Modal visible={picking} transparent animationType="slide" onRequestClose={() => setPicking(false)}>
        <Pressable style={styles.pickerScrim} onPress={() => setPicking(false)} />
        <View style={[styles.picker, { paddingBottom: insets.bottom + 20 }]}>
          <Text style={styles.pickerTitle}>{s.record.followRoute}</Text>
          <ScrollView style={styles.pickerList}>
            {routes.map((r) => (
              <Pressable
                key={r.id}
                onPress={() => {
                  setFollowRoute(r);
                  setPicking(false);
                  frameRoute(r);
                }}
                accessibilityRole="button"
                style={styles.pickerRow}>
                <Icon name="compass" size={17} color={c.acc} />
                <View style={styles.pickerText}>
                  <Text style={styles.pickerName} numberOfLines={1}>
                    {r.name}
                  </Text>
                  <Text style={styles.pickerSub} numberOfLines={1}>
                    {formatDistance(r.distanceM ?? 0)}
                  </Text>
                </View>
                <Icon name="chevronRight" size={15} color={c.tmut} />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  // No margin of its own: `controls` already spaces its children by 10, and a second 10
  // here was height the peek budget did not know about.
  activityRow: { flexDirection: 'row', gap: 8 },
  activityChip: {
    flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center',
    borderRadius: radius.md, backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
  },
  activityChipOn: { borderColor: c.acc, backgroundColor: tint(c.acc, 0.12) },
  activityText: { ...type.label, color: c.tsec },
  activityTextOn: { color: c.acc },

  followRoute: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10,
    minHeight: 48, paddingHorizontal: 16, borderRadius: radius.md,
    backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
  },
  followRouteText: { ...type.label, color: c.tsec, flex: 1 },
  followRouteTextOn: { color: c.acc },

  pickerScrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  picker: {
    backgroundColor: c.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl,
    paddingHorizontal: 20, paddingTop: 20, gap: 12, maxHeight: '70%',
  },
  pickerTitle: { ...type.heading, color: c.tprim },
  pickerList: { flexGrow: 0 },
  pickerRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56,
    paddingHorizontal: 14, marginBottom: 8, borderRadius: radius.md,
    backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
  },
  pickerText: { flex: 1, gap: 2 },
  pickerName: { ...type.bodySemibold, color: c.tprim },
  pickerSub: { ...type.caption, color: c.tmut },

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
