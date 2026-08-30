/**
 * Public surface of the offline-map feature. The rest of the app should import
 * only from here so the feature can later drop into the full Expo app beside the
 * safety and weather modules without reaching into its internals.
 */
/** Exposed so the trip screens can draw a route inside their own small map card. */
export { RouteLayer } from './components/RouteLayer';
export { boundsOf, SavedRouteLayer } from './components/SavedRouteLayer';
export { FacilityMarkers } from './components/FacilityMarkers';
/**
 * Taiwan relief and contours from NLSC — what the app draws terrain with. See the file
 * header for its offline caveat.
 */
export { Terrain3D } from './components/Terrain3D';
export { TRAIL_POINTS } from './route/trails';
export { toCameraBounds } from './lib/cameraBounds';
export { ReliefLayer } from './components/ReliefLayer';
export { Attribution } from './components/Attribution';

export {
  DEFAULT_ZOOM,
  HEHUANSHAN_CENTER,
  HEHUANSHAN_REGION,
  MAP_STYLE_URL,
  MAP_STYLE_URL_DARK,
  FLY_MS,
  FOLLOW_ZOOM,
  MAPBOX_GROUND_BEFORE_ID,
  TERRAIN_PITCH,
  MAPBOX_STYLE_OUTDOORS,
  MAPBOX_STYLE_SATELLITE,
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
  getCachedFix,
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
