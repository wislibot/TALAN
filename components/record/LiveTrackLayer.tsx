/**
 * The recorded line, read from SQLite and handed to MapLibre.
 *
 * Three constraints shape this, and all of them are about a six-hour hike rather
 * than a five-minute demo.
 *
 * **Never hold the whole track in React state.** At 1 Hz a long day is ~21,600
 * points; re-rendering a component whose props contain all of them will kill the
 * frame rate long before storage feels it. Points accumulate in a ref, fetched
 * incrementally with `getPointsSince`, and only a smoothed, decimated copy reaches
 * the map.
 *
 * **Rebuild incrementally.** An earlier version re-ran the whole split on every tick
 * and handed `ShapeSource` a fresh collection, which it then `JSON.stringify`s in
 * full — 21,600 points serialised once per second, the exact cost the note above
 * claims to avoid. Runs are now extended in place and only rebuilt when a run's
 * quality flips.
 *
 * **Degraded stretches are drawn differently, not hidden.** A fix that failed the
 * accuracy or speed test is kept — the gap in the line is honest — but drawn dashed
 * and amber, so a confident solid line never crosses terrain nobody walked. That is
 * the 溯溪 case: a wet phone in a narrow gorge gets multipath off both walls and the
 * fix wanders across the ridge. A track that looks certain there is the kind that
 * gets shared and followed by someone else.
 */
import { LineLayer, ShapeSource } from '@rnmapbox/maps';
import { useCallback, useEffect, useRef, useState } from 'react';

import { ROUTE_LINE_COLOR, ROUTE_LINE_WIDTH } from '@/components/map';
import { UI_POLL_MS } from '@/lib/tracking/constants';
import { getPointsSince, type TrackPoint } from '@/lib/tracking/db';
import { smoothTrack } from '@/lib/tracking/smooth';
import { useColors } from '@/state/ThemeContext';

/**
 * Most points a single drawn run keeps, applied to the smoothed line.
 *
 * Uniform decimation rather than Douglas–Peucker: it is O(n), needs no history, and
 * at these zooms the difference is invisible. Full fidelity stays on disk for the
 * summary and any later export.
 */
const MAX_DRAWN = 800;

type Coord = [number, number];

interface Run {
  valid: boolean;
  points: TrackPoint[];
}

/** Extend the last run, or start a new one when quality flips. */
function appendToRuns(runs: Run[], fresh: TrackPoint[]): void {
  for (const p of fresh) {
    const valid = p.valid === 1;
    const last = runs[runs.length - 1];
    if (!last || last.valid !== valid) {
      // Seed the new run with the joining point, or the line breaks at every quality
      // change and the track reads as shot full of holes.
      const seed = last && last.points.length > 0 ? [last.points[last.points.length - 1]] : [];
      runs.push({ valid, points: seed });
    }
    runs[runs.length - 1].points.push(p);
  }
}

function decimate<T>(items: T[], max: number): T[] {
  if (items.length <= max) return items;
  const step = Math.ceil(items.length / max);
  const out: T[] = [];
  for (let i = 0; i < items.length; i += step) out.push(items[i]);
  // Always keep the newest point: it is where the walker is, and dropping it makes
  // the line lag behind the puck.
  const last = items[items.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

function runToFeature(run: Run): GeoJSON.Feature<GeoJSON.LineString> | null {
  if (run.points.length < 2) return null;
  // Smoothing happens here, between storage and the screen, never on the stored
  // points — raw fixes are immutable, so a better algorithm later re-renders old
  // tracks correctly instead of inheriting today's arithmetic.
  //
  // Before the decimation, not after. Smoothing reads how far apart the fixes are to
  // decide whether a bend is real (see smooth.ts); decimating first hands it a line
  // whose points are two or three times further apart than the receiver's, which
  // both hides that signal and widens every average. On a track long enough to
  // decimate — about 11 km of good fixes — that was the difference between a
  // switchback apex drawn ~19 m off and one drawn ~36 m off.
  const smoothed = smoothTrack(
    run.points.map((p) => ({ lat: p.lat, lng: p.lng, accM: p.acc_m })),
  );
  const kept = decimate(smoothed, MAX_DRAWN);
  if (kept.length < 2) return null;
  const coordinates: Coord[] = kept.map((p) => [p.lng, p.lat]);
  return {
    type: 'Feature',
    properties: { valid: run.valid },
    geometry: { type: 'LineString', coordinates },
  };
}

interface LiveTrackLayerProps {
  sessionId: string;
  /**
   * Stop polling once the track cannot grow.
   *
   * A finished session is read once. Left polling, a summary screen would query
   * SQLite every second forever for rows that never change.
   */
  live?: boolean;
}

export function LiveTrackLayer({ sessionId, live = true }: LiveTrackLayerProps) {
  const c = useColors();
  const runs = useRef<Run[]>([]);
  const lastSeq = useRef(-1);
  const [fc, setFc] = useState<GeoJSON.FeatureCollection<GeoJSON.LineString> | null>(null);

  const rebuild = useCallback(() => {
    const features = runs.current
      .map(runToFeature)
      .filter((f): f is GeoJSON.Feature<GeoJSON.LineString> => f !== null);
    setFc({ type: 'FeatureCollection', features });
  }, []);

  useEffect(() => {
    // A different session starts from nothing; leaving the refs would draw the last one.
    runs.current = [];
    lastSeq.current = -1;
    setFc(null);
  }, [sessionId]);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const fresh = await getPointsSince(sessionId, lastSeq.current).catch(() => []);
      if (!alive || fresh.length === 0) return;
      appendToRuns(runs.current, fresh);
      lastSeq.current = fresh[fresh.length - 1].seq;
      rebuild();
    };
    void tick();
    if (!live) return;
    const timer = setInterval(tick, UI_POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [sessionId, rebuild, live]);

  if (!fc || fc.features.length === 0) return null;

  return (
    <ShapeSource id="live-track" shape={fc}>
      {/* Solid where the fix was trustworthy. */}
      <LineLayer
        id="live-track-ok"
        filter={['==', ['get', 'valid'], true]}
        style={{
          lineCap: 'round',
          lineJoin: 'round',
          lineColor: ROUTE_LINE_COLOR,
          lineWidth: ROUTE_LINE_WIDTH,
        }}
      />
      {/* Dashed and amber where it was not. Same geometry, different promise. */}
      <LineLayer
        id="live-track-degraded"
        filter={['==', ['get', 'valid'], false]}
        style={{
          lineCap: 'butt',
          lineJoin: 'round',
          lineColor: c.warning,
          lineWidth: ROUTE_LINE_WIDTH,
          lineDasharray: [2, 2],
        }}
      />
    </ShapeSource>
  );
}
