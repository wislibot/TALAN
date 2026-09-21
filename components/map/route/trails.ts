/**
 * Taiwan's trails from OpenStreetMap: trail geometry (WKT) + facilities (POIs), built by
 * scripts/build-osm-trails.mjs from the Geofabrik Taiwan extract (`npm run trails`).
 *
 * The list is indexed cheaply up front; a trail's full geometry is only parsed
 * when it's selected (some trails have hundreds of points). The JSON is bundled
 * via `require`, so nothing loads from the network.
 */
import type {
  BoundingBox,
  FacilityPoint,
  OfflineRegionDef,
  RouteTrack,
  TrailSummary,
} from '../types';
import { formatDistance } from './gpx';

interface RawFacility {
  TrailFacilityID: string;
  TrailFacilityName: string | null;
  PositionLat: number | null;
  PositionLon: number | null;
}
interface RawFacilityGroup {
  TrailID: string;
  Facilities: RawFacility[] | null;
}
/**
 * Shape produced by scripts/build-osm-trails.mjs and checked by `npm run trails:check`:
 * coordinates[0] is the trailhead; lengthM is the geodesic length of the full-resolution
 * trail; heightM is its highest point from a DEM — never null, the build drops a trail it
 * cannot measure; minutes is always null, because OSM carries no walking times and the
 * app never estimates one.
 */
interface RawTrail {
  id: string;
  name: string;
  alt?: string[];
  geom: string;
  lengthM: number | null;
  heightM: number;
  minutes: number | null;
  place: string | null;
  desc?: string;
}

// JSON is bundled via Metro's require (no network, no native file-system module).
const trailFile = require('../../../assets/data/trails.json') as { trails: RawTrail[] };
const facilityFile = require('../../../assets/data/TrailFacilityList.json') as {
  TrailFacilities: RawFacilityGroup[];
};

type Coord = [number, number];

/**
 * Parse `"x y[ z], x y[ z], …"` into `[lng, lat]` pairs (elevation dropped).
 *
 * Consecutive duplicates are collapsed. Rounding coordinates in the build can create
 * them (it strips them too, but the parser does not rely on that) — each one a
 * zero-length segment that MapLibre logs as "Invalid geometry in line layer" before
 * discarding it.
 */
function parseCoordList(inner: string): Coord[] {
  const pts: Coord[] = [];
  for (const token of inner.split(',')) {
    const parts = token.trim().split(/\s+/);
    const lng = Number(parts[0]);
    const lat = Number(parts[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    const prev = pts[pts.length - 1];
    if (prev && prev[0] === lng && prev[1] === lat) continue;
    pts.push([lng, lat]);
  }
  return pts;
}

/**
 * Parse a WKT geometry string into a GeoJSON geometry. Handles all four shapes
 * in the feed: `LINESTRING`, `LINESTRING Z`, `MULTILINESTRING`, `MULTILINESTRING Z`.
 */
function parseWkt(wkt: string): GeoJSON.LineString | GeoJSON.MultiLineString | null {
  if (!wkt) return null;

  if (wkt.startsWith('MULTILINESTRING')) {
    const inner = wkt.slice(wkt.indexOf('('), wkt.lastIndexOf(')') + 1);
    const segments: Coord[][] = [];
    const groupRe = /\(([^()]*)\)/g;
    let match: RegExpExecArray | null;
    while ((match = groupRe.exec(inner)) !== null) {
      const coords = parseCoordList(match[1]);
      if (coords.length >= 2) segments.push(coords);
    }
    if (segments.length === 0) return null;
    if (segments.length === 1) return { type: 'LineString', coordinates: segments[0] };
    return { type: 'MultiLineString', coordinates: segments };
  }

  const start = wkt.indexOf('(');
  if (start < 0) return null;
  const coords = parseCoordList(wkt.slice(start + 1, wkt.lastIndexOf(')')));
  if (coords.length < 2) return null;
  return { type: 'LineString', coordinates: coords };
}

/** Iterate every `[lng, lat]` in a Line/MultiLine geometry. */
function eachCoord(
  geom: GeoJSON.LineString | GeoJSON.MultiLineString,
  fn: (c: Coord) => void,
): void {
  if (geom.type === 'LineString') {
    for (const c of geom.coordinates) fn(c as Coord);
  } else {
    for (const seg of geom.coordinates) for (const c of seg) fn(c as Coord);
  }
}

function boundsOf(geom: GeoJSON.LineString | GeoJSON.MultiLineString): BoundingBox {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  let count = 0;
  eachCoord(geom, ([lng, lat]) => {
    if (lng < west) west = lng;
    if (lng > east) east = lng;
    if (lat < south) south = lat;
    if (lat > north) north = lat;
    count++;
  });
  return count > 0 ? [west, south, east, north] : [121.27, 24.14, 121.27, 24.14];
}

function pointCountOf(geom: GeoJSON.LineString | GeoJSON.MultiLineString): number {
  let count = 0;
  eachCoord(geom, () => count++);
  return count;
}

// ── Index (cheap: no geometry parsed) ──────────────────────────────────────

const trailById = new Map<string, RawTrail>();
for (const t of trailFile.trails) trailById.set(t.id, t);

/** All trails as lightweight summaries for the picker, sorted by name. */
export const TRAIL_INDEX: TrailSummary[] = trailFile.trails
  .map((t) => ({
    id: t.id,
    name: t.name,
    lengthMeters: t.lengthM ?? 0,
    search: [t.name, ...(t.alt ?? [])].join(' ').toLowerCase(),
    heightMeters: t.heightM,
    minutes: t.minutes,
    place: t.place,
    description: t.desc,
  }))
  .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));

/**
 * One point per trail, for the picker's map.
 *
 * Built from a regex over the WKT string rather than by parsing it. The geometries are
 * most of a ~2 MB file, and a full parse would allocate every coordinate pair at mount
 * to use one per trail. The first pair is all a marker needs, and the build guarantees
 * it is the trailhead.
 *
 * Shipped as a ready-made FeatureCollection because that is what a `ShapeSource` wants,
 * and building it once at module scope keeps it off every render.
 */
const FIRST_COORD = /\(\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/;

export const TRAIL_POINTS: GeoJSON.FeatureCollection<GeoJSON.Point> = {
  type: 'FeatureCollection',
  features: trailFile.trails.flatMap((t) => {
    const m = FIRST_COORD.exec(t.geom ?? '');
    if (!m) return [];
    const lng = Number(m[1]);
    const lat = Number(m[2]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return [];
    return [
      {
        type: 'Feature' as const,
        // The id doubles as what a tap hands back, so the marker and the list row agree
        // on which trail was picked.
        properties: { id: t.id, name: t.name },
        geometry: { type: 'Point' as const, coordinates: [lng, lat] },
      },
    ];
  }),
};

// ── Facilities (cheap: just points) ────────────────────────────────────────

const facilitiesByTrailId = new Map<string, FacilityPoint[]>();
for (const group of facilityFile.TrailFacilities) {
  const points: FacilityPoint[] = [];
  for (const f of group.Facilities ?? []) {
    if (f.PositionLat != null && f.PositionLon != null) {
      points.push({
        id: f.TrailFacilityID,
        name: f.TrailFacilityName ?? '',
        lng: f.PositionLon,
        lat: f.PositionLat,
      });
    }
  }
  if (points.length > 0) facilitiesByTrailId.set(group.TrailID, points);
}

// ── On-demand loaders ──────────────────────────────────────────────────────

/** Parse a single trail's geometry into a {@link RouteTrack}, or null if invalid. */
export function getTrailTrack(id: string): RouteTrack | null {
  const trail = trailById.get(id);
  if (!trail?.geom) return null;
  const geometry = parseWkt(trail.geom);
  if (!geometry) return null;

  return {
    id: trail.id,
    name: trail.name,
    geojson: { type: 'Feature', properties: { id: trail.id }, geometry },
    bounds: boundsOf(geometry),
    // The build measured the length on the full-resolution line; the shipped geometry
    // is simplified, so summing it would read short. Ascent is not computed.
    stats: { distanceMeters: trail.lengthM ?? 0, pointCount: pointCountOf(geometry) },
  };
}

/** Facility POIs for a trail (empty if none). */
export function getTrailFacilities(id: string): FacilityPoint[] {
  return facilitiesByTrailId.get(id) ?? [];
}

/** ~1 km of margin (in degrees) added around a trail's bounds for its offline area. */
const TRAIL_REGION_PADDING = 0.01;

/**
 * An {@link OfflineRegionDef} covering a trail (its bounds plus a small margin),
 * so the offline panel can download the map tiles around the selected trail.
 */
export function trailRegion(track: RouteTrack): OfflineRegionDef {
  const [west, south, east, north] = track.bounds;
  const p = TRAIL_REGION_PADDING;
  return {
    id: `trail-${track.id}`,
    name: track.name,
    subtitle: `Trail · ${formatDistance(track.stats.distanceMeters)}`,
    bounds: [west - p, south - p, east + p, north + p],
    minZoom: 10,
    maxZoom: 14,
  };
}
