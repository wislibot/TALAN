/**
 * All 202 trails as points on the picker's map, clustered.
 *
 * Clustering is `ShapeSource`'s own — one prop, not a hand-rolled grid. The prototype
 * faked this with five hard-coded pills; the counts are real now, and they split and
 * merge as you zoom because the renderer recomputes them per tile rather than the app
 * recomputing them per render.
 *
 * Everything is drawn by the GPU from a single source. Two hundred React views pinned to
 * coordinates would each be a native view to lay out and recycle on every camera change,
 * which is what makes marker-heavy maps stutter; two layers over one source do not care
 * how many points there are.
 */
import { CircleLayer, ShapeSource, SymbolLayer } from '@rnmapbox/maps';

import { TRAIL_POINTS } from '@/components/map';
import { useColors } from '@/state/ThemeContext';

/** Below this the whole island is one blob and the counts stop meaning anything. */
const CLUSTER_MAX_ZOOM = 12;
/** Pixel radius points merge within. Roughly a thumb, so clusters stay tappable. */
const CLUSTER_RADIUS = 48;

interface TrailPointsLayerProps {
  /** Trail id of the tapped point, or null when a cluster was tapped. */
  onSelect: (trailId: string) => void;
}

export function TrailPointsLayer({ onSelect }: TrailPointsLayerProps) {
  const c = useColors();

  return (
    <ShapeSource
      id="trail-points"
      shape={TRAIL_POINTS}
      cluster
      clusterMaxZoomLevel={CLUSTER_MAX_ZOOM}
      clusterRadius={CLUSTER_RADIUS}
      onPress={(e) => {
        const f = e.features?.[0];
        // A cluster carries `point_count` and no trail id. Tapping one is a zoom
        // gesture, not a selection, and the camera handles that on its own — so the
        // only thing worth reporting up is a real trail.
        const id = f?.properties?.id;
        if (typeof id === 'string') onSelect(id);
      }}>
      {/* Clusters: one circle, one count. Radius grows with the count so a group of
          forty reads as bigger than a group of three without needing to be read. */}
      <CircleLayer
        id="trail-cluster-circle"
        filter={['has', 'point_count']}
        style={{
          circleColor: c.acc,
          circleRadius: ['step', ['get', 'point_count'], 16, 10, 20, 50, 26],
          circleStrokeWidth: 2,
          circleStrokeColor: c.accInk,
        }}
      />
      <SymbolLayer
        id="trail-cluster-count"
        filter={['has', 'point_count']}
        style={{
          textField: ['get', 'point_count_abbreviated'],
          textSize: 13,
          textColor: c.accInk,
          // The count belongs to the circle under it, so it must never be moved aside
          // or dropped to make room for a basemap label.
          textAllowOverlap: true,
          textIgnorePlacement: true,
        }}
      />

      {/* Single trails. Smaller, same colour, so the two read as one family. */}
      <CircleLayer
        id="trail-point"
        filter={['!', ['has', 'point_count']]}
        style={{
          circleColor: c.acc,
          circleRadius: 7,
          circleStrokeWidth: 2,
          circleStrokeColor: c.accInk,
        }}
      />
    </ShapeSource>
  );
}
