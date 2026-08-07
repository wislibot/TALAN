import { colors } from '@/components/map/theme/tokens';
import type { LngLat, OfflineRegionDef } from './types';

/**
 * 合歡山 (Hehuanshan) — the spike's home view. MapLibre coordinates are
 * `[longitude, latitude]`.
 */
export const HEHUANSHAN_CENTER: LngLat = [121.27, 24.14];

/** Zoom the map opens at. */
export const DEFAULT_ZOOM = 12.5;

/**
 * Map style for Stage A.
 *
 * OpenFreeMap serves OpenStreetMap-derived vector tiles, glyphs and sprites for
 * free with no API key and an open usage policy, so it is safe to render and to
 * cache offline (unlike Google/Mapbox, whose terms forbid caching). In Stage B
 * this is swapped for a self-hosted/bundled style backed by our own PMTiles so
 * that nothing loads from the network at runtime.
 *
 * Tiles top out at zoom 14, which bounds {@link HEHUANSHAN_REGION}'s maxZoom.
 */
export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

/**
 * Dark counterpart, used when the app is in its dark theme.
 *
 * Both styles read the same `openmaptiles` vector source
 * (`https://tiles.openfreemap.org/planet`) and differ only in client-side paint, so
 * following the theme costs nothing offline: a region downloaded in one renders in
 * the other from the same cached tiles. That matters here more than it looks —
 * a full-brightness white map is the one thing on this app you do not want in your
 * hand at 04:00 on a ridge.
 */
export const MAP_STYLE_URL_DARK = 'https://tiles.openfreemap.org/styles/dark';

/** Attribution text we must keep visible on the map (OSM requirement). */
export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';

/**
 * Credit for the bundled trail data (Forestry Agency open data via data.gov.tw).
 * Its Open Government Data License requires attribution.
 */
export const TRAIL_ATTRIBUTION = '步道資料 © 林業及自然保育署 (data.gov.tw)';

/**
 * The single region this spike downloads: a box around Hehuanshan covering the
 * 合歡山主峰 / 武嶺 / 石門山 cluster. ~18 km across — small enough to download
 * quickly on the trailhead's signal, large enough to pan around offline.
 */
export const HEHUANSHAN_REGION: OfflineRegionDef = {
  id: 'hehuanshan',
  name: '合歡山 Hehuanshan',
  subtitle: 'Main-peak cluster · Nantou/Hualien',
  bounds: [121.18, 24.06, 121.36, 24.22],
  minZoom: 10,
  maxZoom: 14,
};

/**
 * Route line styling: an accent-blue stroke over a white casing so the trail
 * stays legible against OpenStreetMap's green terrain. The casing is drawn as a
 * wider line beneath the main stroke.
 */
export const ROUTE_LINE_COLOR = colors.accent;
export const ROUTE_CASING_COLOR = colors.surface;
export const ROUTE_LINE_WIDTH = 4;
export const ROUTE_CASING_WIDTH = 8;

/** Facility (POI) marker colour — orange, distinct from the blue line and green/red endpoints. */
export const FACILITY_COLOR = '#EA580C';
