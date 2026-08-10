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

/**
 * Elevation tiles, for hillshading.
 *
 * AWS's Open Data programme hosts Mapzen/Terrarium-encoded terrain tiles as a
 * plain static bucket: no API key, no registration, and — the part that decides
 * it for this app — no prohibition on caching. Satellite imagery would have been
 * the obvious way to make the map look less empty, but Mapbox caps offline
 * caching at 30 days and Bing forbids it outright, which is incompatible with an
 * app whose whole promise is working with no signal.
 *
 * Terrain is also the more useful answer. Under tree canopy a satellite photo is
 * a green rectangle; a hillshade tells you where the ridge is, which way the
 * ground falls, and how steep the next kilometre gets.
 *
 * Measured over Hehuanshan, August 2026: HTTP 200 at every zoom z10–z14,
 * averaging 77 KB/tile. That is ~2.5x a vector tile, but tiles were only 0.3 MB
 * of a 17.3 MB pack, so terrain is close to free next to the fonts.
 */
export const TERRAIN_DEM_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

/**
 * Terrarium encoding, not Mapbox's. The two pack elevation into RGB differently
 * and declaring the wrong one produces a plausible-looking but wrong surface —
 * hills in the wrong places rather than an obvious error.
 */
export const TERRAIN_DEM_ENCODING = 'terrarium' as const;

/**
 * Highest elevation zoom to fetch — deliberately **below** what the source offers.
 *
 * This looks like a mistake and is the single most effective fix for harsh relief.
 * Hillshading derives from the slope in each pixel's immediate neighbourhood, so at
 * full resolution small terrain details dominate the image and it reads as noise
 * rather than landform. A tester described it as causing dizziness, which is the
 * expected result of a high-contrast, high-frequency texture covering the screen.
 *
 * The standard cartographic remedy is to generalise the terrain data before shading
 * it. Capping the source here does exactly that for free: MapLibre overzooms a
 * coarser elevation tile, so the shading is smoothed rather than pixel-sharp. It
 * also cuts DEM bytes, since z11 covers 16x the ground area of z14 per tile.
 *
 * The tiles themselves go higher — this is our choice, not the source's limit.
 */
export const TERRAIN_DEM_MAX_ZOOM = 11;

/** Attribution text we must keep visible on the map (OSM requirement). */
export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';

/** Credit for the elevation data behind the hillshade. */
export const TERRAIN_ATTRIBUTION = '地形 © Mapzen / AWS Terrain Tiles';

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
