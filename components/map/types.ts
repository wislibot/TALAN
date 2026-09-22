/**
 * Public, framework-light types for the offline-map feature. These describe the
 * feature's boundary so the rest of the app (and later the safety / weather
 * modules) can talk to the map without importing MapLibre internals.
 */

/** `[longitude, latitude]`, matching MapLibre/GeoJSON ordering. */
export type LngLat = [longitude: number, latitude: number];

/** `[west, south, east, north]` bounding box, matching MapLibre's order. */
export type BoundingBox = [west: number, south: number, east: number, north: number];

/** A region the user can download for offline use. */
export interface OfflineRegionDef {
  /** Stable id used as the MapLibre offline-pack name and lookup key. */
  id: string;
  /** Display title, e.g. the mountain's name. */
  name: string;
  /** Short secondary label, e.g. a romanisation or area note. */
  subtitle: string;
  /** Area to cache. */
  bounds: BoundingBox;
  /** Lowest zoom to cache (overview). */
  minZoom: number;
  /** Highest zoom to cache (detail). */
  maxZoom: number;
}

/** Download lifecycle of a region's offline pack. */
export type DownloadState = 'absent' | 'downloading' | 'complete' | 'error';

/** Snapshot of a region's on-device offline pack. */
export interface OfflineRegionStatus {
  state: DownloadState;
  /** 0–100. */
  percentage: number;
  /** Bytes currently stored on device for this pack. */
  bytes: number;
  /** Tiles currently stored on device for this pack. */
  tileCount: number;
}

/** A single recorded track point. `ele` (metres) is present only if the GPX has it. */
export interface RoutePoint {
  lng: number;
  lat: number;
  ele?: number;
}

/** Derived summary of a route, shown in the UI. */
export interface RouteStats {
  /** Total planar-ish length along the track, in metres (haversine sum). */
  distanceMeters: number;
  /** Sum of positive elevation deltas, in metres. Undefined if the GPX has no elevation. */
  ascentMeters?: number;
  /** Number of track points. */
  pointCount: number;
}

/**
 * A parsed hiking route ready to render on the map. Kept framework-light (plain
 * GeoJSON + numbers) so the rest of the app can consume it without importing
 * MapLibre internals.
 */
export interface RouteTrack {
  /** Stable id, used as the MapLibre source/layer id. */
  id: string;
  /** Display name (from the GPX `<name>` / trail name, or a fallback). */
  name: string;
  /**
   * The track geometry as a GeoJSON feature (`[lng, lat]` coordinates). A single
   * path is a `LineString`; a trail with disjoint segments is a `MultiLineString`.
   */
  geojson: GeoJSON.Feature<GeoJSON.LineString | GeoJSON.MultiLineString>;
  /** `[west, south, east, north]` bounds enclosing the track. */
  bounds: BoundingBox;
  /** Summary stats. */
  stats: RouteStats;
}

/** A point of interest along a trail (parking, viewpoint, toilet, …). */
export interface FacilityPoint {
  id: string;
  /** Traditional Chinese, as OSM names it (or its type, 廁所, when it has no name). */
  name: string;
  /** English: OSM's name:en, else generated at build time. Always present. */
  nameEn: string;
  lng: number;
  lat: number;
}

/** Lightweight trail entry for the picker list (no geometry parsed yet). */
export interface TrailSummary {
  id: string;
  /** Traditional Chinese, as OSM names it. */
  name: string;
  /**
   * English: OSM's name:en, else generated at build time — pinyin for the proper
   * name, the generic part translated (挑硫古道 → Tiaoliu Historic Trail).
   */
  nameEn: string;
  /** Trail length in metres (geodesic, measured on the full-resolution line). */
  lengthMeters: number;
  /**
   * Lower-cased searchable text: both names, the English run together (so "qixing"
   * and "qixingmountain" both hit), alternate names and both 台/臺 spellings.
   */
  search: string;
  /** Highest point in metres, sampled from a DEM along the line. Always present. */
  heightMeters: number;
  /** Signposted walking time in minutes. OSM carries none, so null — never estimated. */
  minutes: number | null;
  /** "縣市 + 鄉鎮" for the trailhead. */
  place: string | null;
  /** The same in English, small to large: "Datong Township, Yilan County". */
  placeEn: string | null;
  /** The trail's OSM description, where it has a real one (usually Traditional Chinese). */
  description?: string;
  /** Its English, where there is one; absent when `description` is already English. */
  descriptionEn?: string;
}
