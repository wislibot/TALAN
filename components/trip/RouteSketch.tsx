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
import { projectTrack } from '@/lib/tracking/project';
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

    // The projection is shared with the share card rather than written twice — see
    // lib/tracking/project.ts for why both axes must come out of one Mercator.
    const points = projectTrack(coords, track.bounds, {
      width: VIEW_W,
      height: VIEW_H,
      padTop: insets.top,
      padRight: insets.right,
      padBottom: insets.bottom,
      padLeft: insets.left,
    });

    return {
      points: points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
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
          <Circle cx={shape.start.x} cy={shape.start.y} r={5} fill={c.success} stroke={c.bg} strokeWidth={2} />
          <Circle cx={shape.end.x} cy={shape.end.y} r={5} fill={c.danger} stroke={c.bg} strokeWidth={2} />
        </Svg>
      ) : null}
    </View>
  );
}
