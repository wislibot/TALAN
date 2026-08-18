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

/**
 * Taiwan shaded relief and contours, from the NLSC's open WMTS.
 *
 * This is the answer to "the map does not look like AllTrails". The gap was never the
 * renderer — MapLibre draws whatever it is given — it was that a *street* style has
 * nothing to say about ground with no roads on it, so a 3,000 m ridge rendered as a flat
 * green field. AllTrails and Gaia look the way they do because a cartographer tinted the
 * terrain; ours computed a hillshade on the phone from raw elevation, which is why it
 * came out harsh enough for a tester to call it dizzying.
 *
 * MOI_SHADERMAP is that cartographer's version for Taiwan: a hypsometric tint — green
 * lowlands through tan to pink at altitude — with soft, low-contrast shading already
 * baked in. Measured over 合歡山 and 新竹, August 2026: HTTP 200 at z8–z17, 30–160 KB
 * per 256px tile, RGBA.
 *
 * Two properties make it usable with no geofence:
 *
 *   • On land every pixel is alpha 255. It is the ground, not a wash.
 *   • Off it — the Taiwan Strait as much as Tokyo — the tile is the same 854-byte fully
 *     transparent PNG, and the coastline between the two is a clean alpha edge. So the
 *     sea and everywhere abroad simply keep the basemap's own colours; there is no bbox
 *     test to hold in sync with the data, and nothing to stop relief being stacked above
 *     the style's water fill.
 *
 * WMTS RESTful order is `{TileMatrix}/{TileRow}/{TileCol}`, i.e. z/y/x — not the z/x/y
 * most XYZ templates use. Both tile schemes are top-left origin, so no `scheme: 'tms'`.
 *
 * Licence: NLSC open data, no registration and no key, and its Open Government Data
 * License requires the credit below to stay on screen.
 */
export const NLSC_RELIEF_TILES =
  'https://wmts.nlsc.gov.tw/wmts/MOI_SHADERMAP/default/GoogleMapsCompatible/{z}/{y}/{x}';

/**
 * Contour lines with their elevations labelled, 20% white wash over transparent.
 *
 * A separate source because contours are **not** in the OpenMapTiles schema — no style
 * against those vector tiles can draw them, at any effort. Verified RGBA with alpha 0
 * across the background and ~51/255 in the wash, so it layers over the relief without
 * washing it out.
 */
export const NLSC_CONTOUR_TILES =
  'https://wmts.nlsc.gov.tw/wmts/MOI_CONTOUR_2/default/GoogleMapsCompatible/{z}/{y}/{x}';

/** NLSC tiles are 256px. MapLibre's RasterSource defaults to 512 and would misalign. */
export const NLSC_TILE_SIZE = 256;

/**
 * Highest NLSC zoom to request — one below what the service offers.
 *
 * z17 answers 200, so this is our choice. Overzooming a z16 tile costs one request
 * instead of four and smooths the relief slightly, which is the direction this app has
 * wanted every time relief has been tuned.
 */
export const NLSC_MAX_ZOOM = 16;

/** Contours below this are hairball, not information. */
export const NLSC_CONTOUR_MIN_ZOOM = 12;

/**
 * Where relief and contours slot into each basemap style.
 *
 * These differ per style because **the two OpenFreeMap styles do not share layer ids**,
 * which was quietly breaking things: `beforeId="park"` was hard-coded at the call sites,
 * `park` exists only in `liberty`, and MLRNLayer's `addBelow` routes through
 * `MLRNMapView.waitForLayer` — an unknown id parks the callback in `layerWaiters`
 * forever and the layer is *silently never added*. No crash, no log. So in the dark
 * theme the hillshade had simply never been drawn.
 *
 * Light (`liberty`, verified order): background, natural_earth, park, park_outline,
 * landuse_residential, landcover_*, waterway_*, water, roads, labels.
 *
 * Relief slots **between `park` and `park_outline`**, which is a narrower gap than it
 * looks. One layer lower and 玉山國家公園 renders as a flat pale-green blob — `park` is
 * `#d8e8c8` at 0.7 — smothering the terrain over precisely the ground this app exists
 * for; that was visible on the emulator the first time this ran. One layer higher and
 * the relief covers `park_outline`, the dashed line that is the only remaining mark of
 * a park boundary, which matters here because entering one needs a 入園證. Between the
 * two, terrain wins and the boundary survives — the same choice Gaia and CalTopo make,
 * drawing protected areas as outlines rather than fills.
 *
 * Above it the translucent landcover fills (wood 0.4, grass 0.3) still tint forest onto
 * real terrain, and `water` still paints lakes and rivers blue over it.
 *
 * Dark: background, water, landcover_*, landuse_park, waterway, … `landuse_park` is
 * flat `rgb(32,32,32)` at full opacity there, so relief goes in above it, at `waterway`.
 * That leaves relief above `water` too — harmless, because NLSC draws no sea: a tile
 * over the Taiwan Strait is the same 854-byte fully transparent PNG as one over Tokyo,
 * and the coastline is a clean alpha edge, verified pixel by pixel.
 *
 * Contours sit higher than relief on purpose: under the landcover fills their labelled
 * elevations lose 40–70% of their contrast, and an unreadable contour label is just
 * texture.
 */
export const RELIEF_BEFORE_ID = 'park_outline';
export const RELIEF_BEFORE_ID_DARK = 'waterway';
export const CONTOUR_BEFORE_ID = 'waterway_tunnel';
export const CONTOUR_BEFORE_ID_DARK = 'waterway';

/**
 * Relief opacity per theme.
 *
 * Full strength in light: it is the ground, and the landcover above it does the muting.
 * Much lower in dark, where a pale hypsometric tint at full strength would turn a night
 * map back into a day map — the one thing you do not want in your hand at 04:00 on a
 * ridge.
 */
export const RELIEF_OPACITY = 1;
export const RELIEF_OPACITY_DARK = 0.35;
export const CONTOUR_OPACITY = 0.55;
export const CONTOUR_OPACITY_DARK = 0.5;

/** Credit for the NLSC relief and contours. Their licence requires it on screen. */
export const NLSC_ATTRIBUTION = '地形 © 內政部國土測繪中心';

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
