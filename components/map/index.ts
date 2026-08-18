/**
 * Public surface of the offline-map feature. The rest of the app should import
 * only from here so the feature can later drop into the full Expo app beside the
 * safety and weather modules without reaching into its internals.
 */
export { MapScreen } from './components/MapScreen';
/** Exposed so the trip screens can draw a route inside their own small map card. */
export { RouteLayer } from './components/RouteLayer';
export { FacilityMarkers } from './components/FacilityMarkers';
/**
 * Taiwan relief and contours from NLSC — what the app draws terrain with. See the file
 * header for its offline caveat.
 */
export { ReliefLayer } from './components/ReliefLayer';
/**
 * On-device hillshading from a global DEM.
 *
 * Superseded by `ReliefLayer` and no longer used by any screen. Kept because it is the
 * only relief that works outside Taiwan, and because its header records which hillshade
 * paint properties cannot cross the native bridge in maplibre-native 13.2.0 — findings
 * that cost a day and would have to be rediscovered.
 */
export { TerrainLayer } from './components/TerrainLayer';
export { Attribution } from './components/Attribution';

export {
  DEFAULT_ZOOM,
  HEHUANSHAN_CENTER,
  HEHUANSHAN_REGION,
  MAP_STYLE_URL,
  MAP_STYLE_URL_DARK,
  NLSC_ATTRIBUTION,
  OSM_ATTRIBUTION,
  // Exported so the live recording line matches the planned route line exactly. Two
  // shades of "the route" on one map would read as two different things.
  ROUTE_LINE_COLOR,
  ROUTE_LINE_WIDTH,
  TERRAIN_ATTRIBUTION,
  TRAIL_ATTRIBUTION,
} from './constants';

export type {
  BoundingBox,
  DownloadState,
  FacilityPoint,
  LngLat,
  OfflineRegionDef,
  OfflineRegionStatus,
  RoutePoint,
  RouteStats,
  RouteTrack,
  TrailSummary,
} from './types';

export { useOfflineRegion, type OfflineRegionController } from './hooks/useOfflineRegion';
export {
  useUserLocation,
  type UserLocationOptions,
  type UserLocationState,
} from './hooks/useUserLocation';
export {
  clearAmbientCache,
  formatBytes,
  hasAnyPack,
  setAmbientCacheLimit,
  TILE_COUNT_LIMIT,
} from './lib/offlineManager';
export { estimateRegion, type EstimateOptions, type RegionEstimate } from './lib/regionSize';
export { parseGpx, formatDistance, type RouteMeta } from './route/gpx';
export { useRoute, useRouteList, type RouteSource, type RouteState } from './route/useRoute';
/** `trailRegion` derives the downloadable area around a trail — the trip wizard's
 *  Download step needs it to offer a real offline pack rather than a simulation. */
export { TRAIL_INDEX, getTrailTrack, getTrailFacilities, trailRegion } from './route/trails';
