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

/**
 * Keeps the line clear of the card's rounded corners and its overlay chrome.
 */
const PAD = 18;

/** Web Mercator y, so north–south is not stretched relative to east–west. */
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

export function RouteSketch({ track }: { track: RouteTrack }) {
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
    const yTop = mercatorY(north);
    const yBottom = mercatorY(south);

    // Guard against a degenerate box — a trail whose points all round to one
    // coordinate would otherwise divide by zero and render nothing.
    const spanX = Math.max(east - west, 1e-9);
    const spanY = Math.max(yTop - yBottom, 1e-9);

    // One scale for both axes, so the route keeps its real shape rather than
    // being stretched to fill the card. A distorted route is a misleading one.
    const scale = Math.min((VIEW_W - PAD * 2) / spanX, (VIEW_H - PAD * 2) / spanY);
    const offsetX = (VIEW_W - spanX * scale) / 2;
    const offsetY = (VIEW_H - spanY * scale) / 2;

    const points = coords.map(([lng, lat]) => {
      const x = offsetX + (lng - west) * scale;
      const y = offsetY + (yTop - mercatorY(lat)) * scale;
      return [x, y] as const;
    });

    return {
      points: points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '),
      start: points[0],
      end: points[points.length - 1],
      viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
    };
  }, [track, size]);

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
