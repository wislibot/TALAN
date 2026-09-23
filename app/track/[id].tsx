/**
 * One saved track, reached from the Tracks segment or straight from Finish.
 *
 * This screen is the reason recording felt like it went nowhere. Sessions were written
 * to `talan-tracks.db` correctly and read by nothing in production: `getLatestSession`
 * had two call sites and both were inside the `__DEV__` probe. A recording that cannot
 * be looked at afterwards is not a feature, it is a log file.
 *
 * Read-only on purpose. A track is a measurement — the only edit offered is the one that
 * is honest about that: delete it. Nothing here recomputes distance or trims points,
 * because the stored points are immutable (decision #3 of the build brief) and a summary
 * that disagreed with them would be the more convincing of the two.
 *
 * OFFLINE: a recorded track is the user's own data and must be visible with no signal.
 * MapLibre queues every child until the style loads and has no failure path, so a failed
 * style takes the recorded line down with it — the same trap `RouteMiniMap` documents.
 * `RouteSketch` is the fallback, drawn from the real coordinates, and its points are
 * loaded only when the style actually fails so the normal path stays one aggregate query.
 */
import { Camera, MapView } from '@rnmapbox/maps';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import {
  Attribution,
  ReliefLayer,
  TERRAIN_PITCH,
  Terrain3D,
  toCameraBounds,
  type BoundingBox,
  type RouteTrack,
} from '@/components/map';
import { LiveTrackLayer } from '@/components/record/LiveTrackLayer';
import { StatGrid, formatSessionDate } from '@/components/record/RecordStats';
import { TrackProfileCard } from '@/components/record/TrackProfileCard';
import { RouteSketch } from '@/components/trip/RouteSketch';
import { useToast } from '@/components/ui/Toast';
import { useMapReady } from '@/hooks/use-map-ready';
import { useMapLabelLocale } from '@/hooks/use-map-label-locale';
import { useMapStyle } from '@/hooks/use-map-style';
import { useLanguage, useStrings } from '@/i18n';
import {
  deleteSession,
  renameSession,
  getPointsSince,
  getSessionExtent,
  getSessionStats,
  type TrackBounds,
  type TrackSession,
  degradedPct,
} from '@/lib/tracking/db';
import { smoothTrack } from '@/lib/tracking/smooth';
import { makeStyles, useColors, useTheme } from '@/state/ThemeContext';
import { radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

/**
 * Smallest span we will hand the camera, in degrees (~55 m).
 *
 * Same reason as `RouteMiniMap`: fitting a zero-area box asks for infinite zoom, and a
 * track recorded from one bench is exactly that box.
 */
const MIN_SPAN = 0.0005;

function toPaddedBox(b: TrackBounds): BoundingBox {
  const dx = Math.max(0, MIN_SPAN - (b.east - b.west)) / 2;
  const dy = Math.max(0, MIN_SPAN - (b.north - b.south)) / 2;
  return [b.west - dx, b.south - dy, b.east + dx, b.north + dy];
}

export default function TrackDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();
  const toast = useToast();

  const [session, setSession] = useState<TrackSession | null>(null);
  const [bounds, setBounds] = useState<TrackBounds | null>(null);
  const [degraded, setDegraded] = useState(0);
  const [name, setName] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [row, extent] = await Promise.all([getSessionStats(id), getSessionExtent(id)]);
      if (!alive) return;
      setSession(row);
      setName(row?.name ?? '');
      setBounds(extent.bounds);
      setDegraded(
        degradedPct(extent),
      );
      setLoaded(true);
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  /**
   * Persist the name when the field loses focus.
   *
   * Skips the write when nothing changed, so tapping into the field and out again does
   * not touch the row. An empty string clears the name — `renameSession` stores null
   * rather than "", so the date takes over again.
   */
  const onCommitName = useCallback(async () => {
    if (!session || name.trim() === (session.name ?? '')) return;
    await renameSession(id, name);
    setSession({ ...session, name: name.trim() || null });
    toast(s.track.nameSaved);
  }, [id, name, session, toast, s.track.nameSaved]);

  /**
   * Hand the track to the system share sheet as text.
   *
   * Text, not a file: GPX export is out of scope for this build, and a half-built export
   * that produced an unopenable file would be worse than none. Text is the honest version
   * of "tell someone where I went" — it lands in LINE, which is how this gets shared in
   * Taiwan anyway.
   */
  /**
   * Was `Share.share({ message })` — three lines of text, because a file share needs a
   * rasteriser and there was none. There is now: the composer renders the real 1080x1920
   * card and hands the PNG to the share sheet.
   */
  const onShare = useCallback(() => {
    if (!session) return;
    router.push(`/track/share?id=${session.id}`);
  }, [session]);

  const onDelete = useCallback(async () => {
    await deleteSession(id);
    toast(s.track.deleted);
    router.replace('/trips');
  }, [id, toast, s.track.deleted]);

  // Deleting navigates away, but a render can still land here first.
  if (loaded && !session) {
    return (
      <View style={[styles.screen, styles.missing, { paddingTop: insets.top + 80 }]}>
        <Icon name="info" size={34} color={c.tmut} />
        <Text style={styles.missingText}>{s.tripDetail.notFound}</Text>
        <Pressable
          onPress={() => router.replace('/trips')}
          accessibilityRole="button"
          style={styles.secondary}>
          <Text style={styles.secondaryText}>{s.tripDetail.back}</Text>
        </Pressable>
      </View>
    );
  }

  // Wall-clock elapsed, which the session row does not store — the same derivation the
  // live sheet does, except the end is known here so it never ticks.
  const elapsedMs =
    session && session.ended_at != null ? Math.max(0, session.ended_at - session.started_at) : 0;

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32 },
        ]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel={s.common.back}
            hitSlop={12}>
            <Icon name="back" size={22} color={c.tprim} />
          </Pressable>
          <View style={[styles.pill, { backgroundColor: tint(c.tmut, 0.14) }]}>
            <Text style={[styles.pillText, { color: c.tsec }]}>{s.track.detailTitle}</Text>
          </View>
        </View>

        {/* The title is the name field. A separate "rename" control would be one more
            thing to find for what is a single line of text, and every track starts
            unnamed — so the affordance has to be where the name already is.

            Committed on blur rather than on every keystroke: one write per edit instead
            of one per character, and no half-typed name persisted if the app dies. */}
        <TextInput
          value={name}
          onChangeText={setName}
          onBlur={() => void onCommitName()}
          placeholder={s.track.namePlaceholder}
          placeholderTextColor={c.tmut}
          style={styles.title}
          returnKeyType="done"
          maxLength={80}
          accessibilityLabel={s.track.namePlaceholder}
          accessibilityHint={s.track.nameHint}
        />
        <Text style={styles.subtitle}>
          {session ? formatSessionDate(session.started_at) : ''}
        </Text>

        <TrackMapCard sessionId={id} bounds={bounds} onExpand={() => setFullscreen(true)} />

        <StatGrid session={session} elapsedMs={elapsedMs} />

        {/* The chart is what the space under the stats is actually for — see
            TrackProfileCard. It renders nothing when the device logged no altitude. */}
        <TrackProfileCard sessionId={id} />

        {/* Only worth saying when it is enough of the track to change how it reads. */}
        {degraded >= 5 ? (
          <View style={styles.note}>
            <Icon name="info" size={15} color={c.tmut} />
            <Text style={styles.noteText}>
              {s.track.degradedNote.replace('{n}', String(degraded))}
            </Text>
          </View>
        ) : null}

        {/* Publishing, above the share card on purpose. This puts the walk — and
            optionally the line itself — where the next party will actually look for it,
            with conditions attached and a route somebody can follow. The card below goes
            outward instead, to people who are not on Talan yet. The two are different
            enough that stacking them by importance is the honest ordering rather than a
            visual preference. */}
        <Pressable
          onPress={() => router.push({ pathname: '/trip/report', params: { sessionId: id } })}
          accessibilityRole="button"
          style={styles.publish}>
          <Icon name="broadcast" size={17} color={c.accInk} />
          <Text style={styles.publishText}>{s.track.publish}</Text>
        </Pressable>

        <Pressable onPress={() => void onShare()} accessibilityRole="button" style={styles.secondary}>
          <Icon name="share" size={17} color={c.tprim} />
          <Text style={styles.secondaryText}>{s.track.share}</Text>
        </Pressable>

        <Pressable onPress={() => void onDelete()} accessibilityRole="button" style={styles.danger}>
          <Text style={styles.dangerText}>{s.track.delete}</Text>
        </Pressable>
      </ScrollView>

      <TrackFullscreen
        visible={fullscreen}
        onClose={() => setFullscreen(false)}
        sessionId={id}
        bounds={bounds}
      />
    </View>
  );
}

/**
 * The track on a map, with the sketch as its offline fallback.
 *
 * Taller than the trip card's 172pt: a recorded track is the whole point of this screen
 * rather than one field of a plan, and a day's wandering needs the height to read as a
 * shape at all.
 */
function TrackMapCard({
  sessionId,
  bounds,
  onExpand,
}: {
  sessionId: string;
  bounds: TrackBounds | null;
  onExpand: () => void;
}) {
  const styles = useStyles();
  const { scheme, terrain, basemap } = useTheme();
  const mapStyle = useMapStyle();
  const labelLocale = useMapLabelLocale();
  const { failed, attempt, mapEvents } = useMapReady();

  const c = useColors();
  const s = useStrings();

  if (failed) {
    return (
      <View style={styles.mapCard}>
        <SketchFallback sessionId={sessionId} bounds={bounds} />
      </View>
    );
  }

  return (
    <View style={styles.mapCard}>
      <MapView
        key={attempt}
        style={StyleSheet.absoluteFill}
        styleURL={mapStyle}
        localizeLabels={labelLocale}
        {...mapEvents}
        attributionEnabled={false}
        logoEnabled={false}
        compassEnabled={false}
        scaleBarEnabled={false}>
        {/* Declarative, not a `fitBounds` effect: the effect would run before the
            native surface exists and the card would open on a whole-world view. */}
        <Camera
          defaultSettings={
            bounds
              ? {
                  bounds: {
                    ...toCameraBounds(toPaddedBox(bounds)),
                    paddingTop: 28,
                    paddingRight: 28,
                    paddingBottom: 28,
                    paddingLeft: 28,
                  },
                }
              : { centerCoordinate: [120.957, 23.47], zoomLevel: 8 }
          }
          // A short track fitted exactly puts the camera past the tile source's detail
          // and the card fills with blank landcover.
          maxZoomLevel={16}
        />
        {terrain === 'on' ? <ReliefLayer dark={scheme === 'dark'} satellite={basemap === 'satellite'} /> : null}
        {/* One-shot: a finished session cannot grow, so polling SQLite every second
            would query forever for rows that never change. */}
        <LiveTrackLayer sessionId={sessionId} live={false} />
      </MapView>

      {/* On the map rather than under it, which is where every mapping app puts its map
          chrome — and it keeps the card's whole area meaning "the map" rather than
          splitting it between a picture and a button. */}
      <Pressable
        onPress={onExpand}
        accessibilityRole="button"
        accessibilityLabel={s.track.expand}
        style={styles.expand}>
        <Icon name="expand" size={18} color={c.tprim} />
      </Pressable>
    </View>
  );
}

/**
 * The same track, given the whole screen.
 *
 * Local rather than a second mode on `FullscreenMap`: that one is built around a trail —
 * its route geometry, its facilities, its attribution rules — and none of that applies to
 * a recording. Sharing the modal chrome is not worth branching two different data paths
 * through one component.
 *
 * Mounted only while open. A map surface holds a GL context and a tile cache, and this
 * screen already keeps one alive in the card behind it.
 */
function TrackFullscreen({
  visible,
  onClose,
  sessionId,
  bounds,
}: {
  visible: boolean;
  onClose: () => void;
  sessionId: string;
  bounds: TrackBounds | null;
}) {
  const c = useColors();
  const s = useStrings();
  const { lang } = useLanguage();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const mapStyle = useMapStyle();
  const labelLocale = useMapLabelLocale();
  const { scheme, terrain, basemap, pitch3d } = useTheme();

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} presentationStyle="fullScreen">
      <View style={styles.screen}>
        {visible ? (
          <MapView
            style={StyleSheet.absoluteFill}
            styleURL={mapStyle}
            localizeLabels={labelLocale}
            attributionEnabled={false}
            logoEnabled={false}
            compassEnabled={false}
            scaleBarEnabled={false}>
            <Camera
              defaultSettings={{
                pitch: pitch3d === 'on' ? TERRAIN_PITCH : 0,
                ...(bounds
                  ? {
                      bounds: {
                        ...toCameraBounds(toPaddedBox(bounds)),
                        paddingTop: insets.top + 64,
                        paddingRight: 32,
                        paddingBottom: insets.bottom + 48,
                        paddingLeft: 32,
                      },
                    }
                  : { centerCoordinate: [120.957, 23.47] as [number, number], zoomLevel: 8 }),
              }}
              maxZoomLevel={17}
            />
            {pitch3d === 'on' ? <Terrain3D /> : null}
            {terrain === 'on' ? (
              <ReliefLayer dark={scheme === 'dark'} satellite={basemap === 'satellite'} />
            ) : null}
            <LiveTrackLayer sessionId={sessionId} live={false} />
          </MapView>
        ) : null}

        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={s.common.close}
          style={[styles.close, { top: insets.top + 8 }]}>
          <Icon name="x" size={22} color={c.tprim} />
        </Pressable>

        <View style={[styles.fullCredit, { bottom: insets.bottom + 16 }]} pointerEvents="none">
          <Attribution lang={lang} />
        </View>
      </View>
    </Modal>
  );
}

/**
 * The recorded line drawn without a basemap.
 *
 * Loads the points itself, and only once the style has already failed — the normal path
 * never pays for this. Smoothed the same way the map layer does it, so the two
 * renderings of one track do not disagree about its shape.
 */
function SketchFallback({ sessionId, bounds }: { sessionId: string; bounds: TrackBounds | null }) {
  const s = useStrings();
  const [track, setTrack] = useState<RouteTrack | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const points = await getPointsSince(sessionId, -1).catch(() => []);
      if (!alive || !bounds) return;
      // Flagged points are dropped here rather than dashed: the sketch has one stroke,
      // and a solid line through a multipath excursion would assert a walk that did not
      // happen. The map layer keeps them, drawn dashed, where the distinction survives.
      const usable = points.filter((p) => p.valid === 1);
      if (usable.length < 2) return;
      const smoothed = smoothTrack(usable.map((p) => ({ lat: p.lat, lng: p.lng, accM: p.acc_m, at: p.at })));
      setTrack({
        id: `track-${sessionId}`,
        name: s.track.detailTitle,
        geojson: {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: smoothed.map((p) => [p.lng, p.lat] as [number, number]),
          },
        },
        bounds: toPaddedBox(bounds),
        stats: { distanceMeters: 0, pointCount: usable.length },
      });
    })();
    return () => {
      alive = false;
    };
  }, [sessionId, bounds, s.track.detailTitle]);

  if (!track) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <RouteSketch track={track} insets={{ top: 20, right: 20, bottom: 20, left: 20 }} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  content: { paddingHorizontal: 16, gap: 4 },

  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
  },
  pill: {
    height: 24,
    paddingHorizontal: 10,
    borderRadius: radius.round,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: { ...type.captionMedium },

  title: { ...type.display, color: c.tprim },
  subtitle: { ...type.label, color: c.tsec },

  mapCard: {
    height: 260,
    marginTop: 14,
    marginBottom: 6,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.card,
  },

  note: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: c.raised,
    borderWidth: 1,
    borderColor: c.line,
  },
  noteText: { ...type.caption, color: c.tsec, flex: 1 },

  publish: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    minHeight: 48, borderRadius: radius.md, backgroundColor: c.acc,
  },
  publishText: { ...type.bodySemibold, color: c.accInk },
  danger: {
    marginTop: 20,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.line,
  },
  dangerText: { ...type.labelSemibold, color: c.danger },

  missing: { alignItems: 'center', gap: 12, paddingHorizontal: 40 },
  missingText: { ...type.body, color: c.tsec, textAlign: 'center' },
  secondary: {
    marginTop: 6,
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: radius.pill,
    // Row, so the share icon sits beside its label rather than above it.
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.card,
  },
  secondaryText: { ...type.labelSemibold, color: c.tprim },

  expand: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.raised,
    borderWidth: 1,
    borderColor: c.line,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  close: {
    position: 'absolute',
    left: 16,
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.raised,
    borderWidth: 1,
    borderColor: c.line,
  },
  fullCredit: { position: 'absolute', left: 16 },
}));
