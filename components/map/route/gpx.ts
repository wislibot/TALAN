/**
 * GPX -> GeoJSON parsing for hiking routes.
 *
 * Pure and framework-free (no MapLibre, no React) so it can be unit-tested and
 * reused. Uses `fast-xml-parser` (pure JS, Hermes-compatible, no DOM) to read
 * `<trkpt lat lon>` / `<ele>` from a GPX document.
 */
import { XMLParser } from 'fast-xml-parser';

import type { BoundingBox, RoutePoint, RouteStats, RouteTrack } from '../types';

/** Identity + display fallbacks used when the GPX omits its own name. */
export interface RouteMeta {
  id: string;
  name: string;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  // Numbers like lat/lon/ele parse to `number`; leave ids/names as strings.
  parseAttributeValue: true,
  parseTagValue: true,
});

/**
 * Loose shape of the fast-xml-parser output for a GPX document. Values are
 * `unknown` where we coerce them ourselves (lat/lon/ele/name).
 */
interface GpxPointNode {
  '@_lat'?: unknown;
  '@_lon'?: unknown;
  ele?: unknown;
}
interface GpxSegNode {
  trkpt?: GpxPointNode | GpxPointNode[];
}
interface GpxTrkNode {
  name?: unknown;
  trkseg?: GpxSegNode | GpxSegNode[];
}
interface GpxRteNode {
  rtept?: GpxPointNode | GpxPointNode[];
}
interface GpxDocument {
  gpx?: {
    metadata?: { name?: unknown };
    trk?: GpxTrkNode | GpxTrkNode[];
    rte?: GpxRteNode | GpxRteNode[];
  };
}

/** Wrap a possibly-absent, possibly-single fast-xml-parser value as an array. */
function toArray<T>(value: T | T[] | undefined | null): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

/** Great-circle distance between two points, in metres. */
function haversineMeters(a: RoutePoint, b: RoutePoint): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Pull `[lng, lat, ele?]` points from every `<trkpt>` (falling back to `<rtept>`). */
function extractPoints(doc: GpxDocument): RoutePoint[] {
  const root = doc.gpx;
  if (!root) return [];

  const raw: GpxPointNode[] = [];
  for (const trk of toArray(root.trk)) {
    for (const seg of toArray(trk.trkseg)) {
      raw.push(...toArray(seg.trkpt));
    }
  }
  // Some GPX files use routes (<rte>/<rtept>) instead of tracks.
  if (raw.length === 0) {
    for (const rte of toArray(root.rte)) {
      raw.push(...toArray(rte.rtept));
    }
  }

  const points: RoutePoint[] = [];
  for (const p of raw) {
    const lat = Number(p['@_lat']);
    const lng = Number(p['@_lon']);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const ele = p.ele == null ? NaN : Number(p.ele);
    points.push({ lng, lat, ...(Number.isFinite(ele) ? { ele } : {}) });
  }
  return points;
}

function computeStats(points: RoutePoint[]): RouteStats {
  let distanceMeters = 0;
  let ascentMeters = 0;
  let hasEle = false;
  for (let i = 1; i < points.length; i++) {
    distanceMeters += haversineMeters(points[i - 1], points[i]);
    const prev = points[i - 1].ele;
    const curr = points[i].ele;
    if (prev != null && curr != null) {
      hasEle = true;
      if (curr > prev) ascentMeters += curr - prev;
    }
  }
  return {
    distanceMeters,
    pointCount: points.length,
    ...(hasEle ? { ascentMeters } : {}),
  };
}

function computeBounds(points: RoutePoint[]): BoundingBox {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const p of points) {
    if (p.lng < west) west = p.lng;
    if (p.lng > east) east = p.lng;
    if (p.lat < south) south = p.lat;
    if (p.lat > north) north = p.lat;
  }
  return [west, south, east, north];
}

/** The GPX document's own name, if present. */
function readName(doc: GpxDocument): string | undefined {
  const root = doc.gpx;
  if (!root) return undefined;
  const name = root.metadata?.name ?? toArray(root.trk)[0]?.name;
  return name == null ? undefined : String(name).trim() || undefined;
}

/**
 * Parse a GPX document into a {@link RouteTrack}. Throws if the document has no
 * usable track points.
 */
export function parseGpx(xml: string, fallback: RouteMeta): RouteTrack {
  const doc = parser.parse(xml) as GpxDocument;
  const points = extractPoints(doc);
  if (points.length < 2) {
    throw new Error(`GPX "${fallback.id}" has too few track points (${points.length}).`);
  }

  return {
    id: fallback.id,
    name: readName(doc) ?? fallback.name,
    geojson: {
      type: 'Feature',
      properties: { id: fallback.id },
      geometry: {
        type: 'LineString',
        coordinates: points.map((p) => [p.lng, p.lat] as [number, number]),
      },
    },
    bounds: computeBounds(points),
    stats: computeStats(points),
  };
}

/** Human-readable distance, e.g. `820 m` or `4.2 km`. */
export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0 m';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}
