/**
 * Public surface of the offline-map feature. The rest of the app should import
 * only from here so the feature can later drop into the full Expo app beside the
 * safety and weather modules without reaching into its internals.
 */
export { MapScreen } from './components/MapScreen';
/** Exposed so the trip screens can draw a route inside their own small map card. */
export { RouteLayer } from './components/RouteLayer';
export { FacilityMarkers } from './components/FacilityMarkers';
export { Attribution } from './components/Attribution';

export {
  DEFAULT_ZOOM,
  HEHUANSHAN_CENTER,
  HEHUANSHAN_REGION,
  MAP_STYLE_URL,
  MAP_STYLE_URL_DARK,
  OSM_ATTRIBUTION,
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
export { formatBytes } from './lib/offlineManager';
export { parseGpx, formatDistance, type RouteMeta } from './route/gpx';
export { useRoute, useRouteList, type RouteSource, type RouteState } from './route/useRoute';
export { TRAIL_INDEX, getTrailTrack, getTrailFacilities } from './route/trails';
