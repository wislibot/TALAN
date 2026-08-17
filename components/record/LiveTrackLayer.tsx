/**
 * The line being recorded, read from SQLite and handed to MapLibre.
 *
 * Two constraints shape this, and both are about a six-hour hike rather than a
 * five-minute demo.
 *
 * **Never hold the whole track in React state.** At 1 Hz a long day is ~21,600
 * points; re-rendering a component whose props contain all of them will kill the
 * frame rate long before storage feels it. So the points are fetched incrementally
 * (`getPointsSince` from the last seq seen) into a ref, and only a decimated copy
 * ever reaches the map.
 *
 * **Degraded stretches are drawn differently, not hidden.** A fix that failed the
 * accuracy or speed test is kept — the gap in the line is honest — but it is drawn
 * dashed and amber so a confident solid line never crosses terrain nobody walked.
 * That is the 溯溪 case: a wet phone in a narrow gorge gets multipath off both walls
 * and the fix wanders across the ridge. A track that looks certain there is the kind
 * that gets shared and followed by someone else.
 */
import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';

import { UI_POLL_MS } from '@/lib/tracking/constants';
import { getPointsSince, type TrackPoint } from '@/lib/tracking/db';
import { ROUTE_LINE_COLOR, ROUTE_LINE_WIDTH } from '@/components/map';
import { useColors } from '@/state/ThemeContext';

/**
 * Most points a single drawn run keeps.
 *
 * Decimation is uniform rather than Douglas–Peucker: it is O(n), it never needs the
 * whole history in memory at once, and at this zoom the difference is invisible. The
 * full-fidelity track stays on disk for the summary and for any later export.
 */
const MAX_DRAWN = 800;

type Coord = [number, number];

/** Split into runs of consecutive same-quality points, so each draws in one style. */
function toRuns(points: TrackPoint[]): { valid: boolean; coords: Coord[] }[] {
  const runs: { valid: boolean; coords: Coord[] }[] = [];
  for (const p of points) {
    const valid = p.valid === 1;
    const last = runs[runs.length - 1];
    if (!last || last.valid !== valid) {
      // Repeat the joining point in the new run, or the line breaks at every
      // quality change and the track looks shot full of holes.
      runs.push({ valid, coords: last ? [last.coords[last.coords.length - 1]] : [] });
    }
    runs[runs.length - 1].coords.push([p.lng, p.lat]);
  }
  return runs.filter((r) => r.coords.length >= 2);
}

function decimate(coords: Coord[], max: number): Coord[] {
  if (coords.length <= max) return coords;
  const step = Math.ceil(coords.length / max);
  const out: Coord[] = [];
  for (let i = 0; i < coords.length; i += step) out.push(coords[i]);
  // Always keep the newest point: it is where the walker is, and dropping it makes
  // the line lag behind the puck.
  const last = coords[coords.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

export function LiveTrackLayer({ sessionId }: { sessionId: string }) {
  const c = useColors();
  const points = useRef<TrackPoint[]>([]);
  const lastSeq = useRef(-1);
  const [fc, setFc] = useState<GeoJSON.FeatureCollection<GeoJSON.LineString> | null>(null);

  const rebuild = useCallback(() => {
    const runs = toRuns(points.current);
    setFc({
      type: 'FeatureCollection',
      features: runs.map((r) => ({
        type: 'Feature',
        properties: { valid: r.valid },
        geometry: { type: 'LineString', coordinates: decimate(r.coords, MAX_DRAWN) },
      })),
    });
  }, []);

  useEffect(() => {
    // A new session starts from nothing; leaving the refs would draw the last one.
    points.current = [];
    lastSeq.current = -1;
    setFc(null);
  }, [sessionId]);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const fresh = await getPointsSince(sessionId, lastSeq.current).catch(() => []);
      if (!alive || fresh.length === 0) return;
      points.current = points.current.concat(fresh);
      lastSeq.current = fresh[fresh.length - 1].seq;
      rebuild();
    };
    void tick();
    const timer = setInterval(tick, UI_POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [sessionId, rebuild]);

  if (!fc || fc.features.length === 0) return null;

  return (
    <GeoJSONSource id="live-track" data={fc}>
      {/* Solid where the fix was trustworthy. */}
      <Layer
        type="line"
        id="live-track-ok"
        filter={['==', ['get', 'valid'], true]}
        layout={{ 'line-cap': 'round', 'line-join': 'round' }}
        paint={{ 'line-color': ROUTE_LINE_COLOR, 'line-width': ROUTE_LINE_WIDTH }}
      />
      {/* Dashed and amber where it was not. Same geometry, different promise. */}
      <Layer
        type="line"
        id="live-track-degraded"
        filter={['==', ['get', 'valid'], false]}
        layout={{ 'line-cap': 'butt', 'line-join': 'round' }}
        paint={{
          'line-color': c.warning,
          'line-width': ROUTE_LINE_WIDTH,
          'line-dasharray': [2, 2],
        }}
      />
    </GeoJSONSource>
  );
}
