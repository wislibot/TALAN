/**
 * The route, drawn without a map.
 *
 * This is what shows when MapLibre cannot render — no signal and no downloaded
 * basemap for the area. It is not decoration and not a placeholder: it draws the
 * trail's **real** geometry, the same coordinates the map would have used, just
 * projected into the card instead of onto tiles.
 *
 * That distinction is the whole point. `RoutePreview` has a drawn fallback for
 * trails with no geometry at all, and it is a generic invented squiggle — fine as
 * an illustration, actively wrong here, because someone looking at this card
 * offline is trying to see *their* route. A made-up line in that moment is worse
 * than a blank card.
 *
 * Why it is needed at all: every child of MapLibre's `<Map>` — layers, sources,
 * even the camera — is queued until the style finishes loading, and the queue is
 * drained only on success. A style that cannot be fetched means nothing is ever
 * added, so the route vanishes along with the basemap despite being local data.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';

import type { RouteTrack } from '@/components/map';
import { useColors } from '@/state/ThemeContext';

/** Fallback inset when a caller does not describe its own chrome. */
const PAD = 18;

/**
 * Room to leave on each edge, in points.
 *
 * Not cosmetic. Unlike the real map — which caps its zoom and so leaves a trail
 * sitting small and central — the sketch scales to fill, which puts the start and
 * end dots hard against the edges. On the preview card that dropped the end dot
 * behind the expand button, and the endpoints are the part of a route someone
 * offline most needs to see. Each surface knows where its own controls are, so
 * each one says.
 */
export interface SketchInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * Web Mercator, so north–south is not stretched relative to east–west.
 *
 * Both axes have to come out of the *same* projection, which is the part an
 * earlier version got wrong: it took y from here but used raw degrees for x.
 * Those differ by 180/π ≈ 57, so the single shared scale below was matching a
 * radian-based height against a degree-based width and flattening every route
 * into a horizontal line. It looked plausible for a ridge walk and absurd for a
 * loop, and it was caught only by drawing a trail whose real shape was known.
 */
function mercatorX(lng: number): number {
  return (lng * Math.PI) / 180;
}

function mercatorY(lat: number): number {
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const r = (clamped * Math.PI) / 180;
  return Math.log(Math.tan(r) + 1 / Math.cos(r));
}

/** Every `[lng, lat]` in a Line or MultiLine geometry, in order. */
function coordsOf(geom: RouteTrack['geojson']['geometry']): [number, number][] {
  return geom.type === 'LineString'
    ? (geom.coordinates as [number, number][])
    : (geom.coordinates.flat() as [number, number][]);
}

export function RouteSketch({
  track,
  insets = { top: PAD, right: PAD, bottom: PAD, left: PAD },
}: {
  track: RouteTrack;
  insets?: SketchInsets;
}) {
  const c = useColors();
  // Measured rather than fixed. A hard-coded viewBox aspect would letterbox: the
  // same component fills a 172pt card and a full portrait screen, and on the
  // fullscreen surface — the one where the sketch is *all* you have — a landscape
  // viewBox would squeeze the route into a band across the middle.
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) setSize({ w: width, h: height });
  };

  const shape = useMemo(() => {
    if (!size) return null;
    const { w: VIEW_W, h: VIEW_H } = size;

    const coords = coordsOf(track.geojson.geometry);
    if (coords.length < 2) return null;

    const [west, south, east, north] = track.bounds;
    const xLeft = mercatorX(west);
    const yTop = mercatorY(north);

    // Guard against a degenerate box — a trail whose points all round to one
    // coordinate would otherwise divide by zero and render nothing.
    const spanX = Math.max(mercatorX(east) - xLeft, 1e-12);
    const spanY = Math.max(yTop - mercatorY(south), 1e-12);

    // The box left over once each edge's chrome is accounted for. Floored so a
    // small card with large insets still yields something drawable.
    const boxW = Math.max(VIEW_W - insets.left - insets.right, 1);
    const boxH = Math.max(VIEW_H - insets.top - insets.bottom, 1);

    // One scale for both axes, so the route keeps its real shape rather than
    // being stretched to fill the card. A distorted route is a misleading one.
    const scale = Math.min(boxW / spanX, boxH / spanY);
    // Centred within the usable box, not within the whole view, so the drawing
    // sits away from the controls rather than merely being smaller.
    const offsetX = insets.left + (boxW - spanX * scale) / 2;
    const offsetY = insets.top + (boxH - spanY * scale) / 2;

    const points = coords.map(([lng, lat]) => {
      const x = offsetX + (mercatorX(lng) - xLeft) * scale;
      const y = offsetY + (yTop - mercatorY(lat)) * scale;
      return [x, y] as const;
    });

    return {
      points: points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '),
      start: points[0],
      end: points[points.length - 1],
      viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
    };
    // The four numbers rather than the object: callers pass an inline literal, so
    // depending on its identity would recompute on every render.
  }, [track, size, insets.top, insets.right, insets.bottom, insets.left]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={onLayout}>
      {/* Nothing to draw until the first layout pass has given us a real box. */}
      {shape ? (
        <Svg style={StyleSheet.absoluteFill} viewBox={shape.viewBox}>
          {/* Cased like the real map layer, so the line reads the same way here. */}
          <Polyline
            points={shape.points}
            fill="none"
            stroke={c.bg}
            strokeWidth={6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Polyline
            points={shape.points}
            fill="none"
            stroke={c.acc}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Circle cx={shape.start[0]} cy={shape.start[1]} r={5} fill={c.success} stroke={c.bg} strokeWidth={2} />
          <Circle cx={shape.end[0]} cy={shape.end[1]} r={5} fill={c.danger} stroke={c.bg} strokeWidth={2} />
        </Svg>
      ) : null}
    </View>
  );
}
