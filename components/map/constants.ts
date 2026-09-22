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
 * The old OpenFreeMap styles. Kept only as a record of what the app rendered before
 * going worldwide — nothing reads them now; `useMapStyle` returns Mapbox URLs.
 *
 * They were the right call while the app was Taiwan-only: free, keyless, and with terms
 * that permitted the bulk offline downloading the app is built around. What ended that
 * was coverage, not cost. `liberty` is a *street* style, so outside Taiwan the app drew
 * a road atlas — see MAP_STACK.md.
 */
export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

/**
 * Dark counterpart. Also unused — Mapbox has no dark Outdoors, and its dark style
 * carries no terrain at all, so the dark theme now keeps Outdoors and lets the app's own
 * chrome carry the night look. See `useMapStyle`.
 */
export const MAP_STYLE_URL_DARK = 'https://tiles.openfreemap.org/styles/dark';

/**
 * Mapbox styles — the global ground, once the app stopped being Taiwan-only.
 *
 * The reason for the switch is in MAP_STACK.md, but the short version is that
 * `liberty` is a *street* style: outside Taiwan the app drew a road atlas, because all
 * of its terrain came from NLSC and NLSC stops at the coastline. Mapbox Outdoors carries
 * `hillshade` and `contour-line` as style layers, worldwide.
 *
 * There is no dark Outdoors. Mapbox's dark style is a street style with no terrain at
 * all, which would undo the whole point, so the dark theme keeps Outdoors and leans on
 * the app's own dark chrome instead. Better a light map with real terrain than a dark
 * one with none — and this is why the two grounds no longer need separate anchors.
 */
export const MAPBOX_STYLE_OUTDOORS = 'mapbox://styles/mapbox/outdoors-v12';

/** Global imagery with roads and labels over it — the worldwide half of satellite mode. */
export const MAPBOX_STYLE_SATELLITE = 'mapbox://styles/mapbox/satellite-streets-v12';

/**
 * Where the NLSC rasters slot into a Mapbox style.
 *
 * `tunnel-minor-case` is the first road layer in **both** `outdoors-v12` (index 21) and
 * `satellite-streets-v12` (index 2), which is why one constant covers both and the
 * per-theme anchor pairs the MapLibre build needed are gone.
 *
 * Everything below it is ground — Mapbox's own `land`, `landcover`, `national-park`,
 * `water`, `hillshade` (13) and `contour-line` (14). Everything above is roads, paths,
 * buildings and labels. So inside Taiwan the NLSC relief covers Mapbox's terrain with
 * better terrain, and outside Taiwan it is alpha 0 and Mapbox's own shows through. No
 * bounding box, same trick as before.
 */
export const MAPBOX_GROUND_BEFORE_ID = 'tunnel-minor-case';

/**
 * Mapbox's global elevation tileset, and the only thing that can drive 3D terrain here.
 *
 * Data to zoom 14; renderers interpolate above that but gain no resolution. NLSC has no
 * equivalent — `DDEM05` is a rendered picture of elevation, not an encoding of it — so
 * unlike relief and imagery this has no Taiwan-specific upgrade to layer over it.
 *
 * `tileSize` 512 is what Mapbox serves for this source; the 256 the NLSC rasters use
 * would sample it at the wrong scale and flatten the terrain.
 */
export const MAPBOX_DEM_SOURCE = 'mapbox://mapbox.terrain-rgb';
export const MAPBOX_DEM_TILE_SIZE = 512;

/**
 * Vertical exaggeration, ramped by zoom rather than fixed.
 *
 * A flat 1.0 was the first attempt, on the reasoning that inflating a slope on a map used
 * to judge walkability is a lie about the mountain. That reasoning survives, but only for
 * *close* views — as a single number it made the feature invisible, which is its own kind
 * of wrong. A "3D terrain" switch that produces no visible terrain is a broken switch.
 *
 * The cartographic literature is clear that this is scale-dependent, not a constant:
 * shadedrelief.com's terrain-mapping guidance says small-scale (wide) maps need more
 * exaggeration than large-scale (close) ones, and that going below 100% has no purpose at
 * all. The arithmetic agrees — Taiwan's 3,952 m of relief across a 400 km island view is
 * under 1% of the frame, so at true scale a whole-island 3D view is indistinguishable
 * from a flat one.
 *
 * The counter-example is just as concrete. Strava's stylised prominence draws sustained
 * complaints from backcountry users that it makes slope angle harder to judge, and people
 * have cancelled over it. That is exactly the failure this ramp avoids: the exaggeration
 * is gone by the zoom where anyone would actually be judging a slope.
 *
 *   z8  (the island)      1.6   nobody reads gradient from this; without it, nothing shows
 *   z11 (a mountain area) 1.35  in between, and ramping rather than stepping
 *   z14+(a trail)         1.0   true scale, where the judgement actually happens
 */
export const TERRAIN_EXAGGERATION: [
  'interpolate',
  ['linear'],
  ['zoom'],
  number,
  number,
  number,
  number,
  number,
  number,
] = ['interpolate', ['linear'], ['zoom'], 8, 1.6, 11, 1.35, 14, 1];

/**
 * Camera pitch in degrees when 3D is on.
 *
 * Enough to read a valley's shape, short of the near-horizontal view where the far half
 * of the screen becomes sky and the near half hides everything behind the first ridge.
 */
export const TERRAIN_PITCH = 55;

/**
 * Zoom the locate button flies to.
 *
 * Close enough that the path you are standing on is a distinguishable line rather than
 * part of a road network, which is the question the button is usually being asked.
 */
export const FOLLOW_ZOOM = 16;

/**
 * How long that flight takes, and why tracking waits for it.
 *
 * Tracking recentres at whatever zoom the camera is at when a fix arrives, so arming it
 * before the flight lands locks the camera at some half-finished zoom — fixes arrive
 * about once a second and the flight takes less than that.
 */
export const FLY_MS = 600;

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

/**
 * Aerial orthophotography of Taiwan, 0.55 m/px, from the same NLSC WMTS.
 *
 * This exists because the hypsometric tint has a blind spot, and it is not a small one.
 * A tint encodes *elevation*: across the Central Mountain Range that is 500–3,800 m of
 * range in one screen and it looks superb. In the hills at 南園 it is 100–300 m — one
 * colour band — so it encodes nothing, and because it is opaque it also hides the vector
 * style's own detail. Rendered side by side at z16 the current basemap is a flat green
 * wash where the orthophoto shows canopy texture, farm plots, tracks and roofs.
 *
 * Measured August 2026: HTTP 200 at z13–z19, 18–24 KB per 256px tile — *cheaper* than
 * the relief PNG, which runs 30–160 KB.
 *
 * One thing behaves differently from the relief, and it drives the design: this is
 * **JPEG, so there is no alpha**. Off the coverage it does not go transparent, it returns
 * a solid `rgb(24,60,76)` — verified over both Tokyo and the Taiwan Strait. The relief's
 * no-geofence trick does not transfer. Panning abroad in satellite mode paints that flat
 * sea colour rather than falling through to the basemap. Acceptable for an app whose
 * trail data stops at the coast, and at least it reads as "no imagery" rather than as
 * terrain, but it is the reason satellite is a mode the user chooses and never a default.
 */
export const NLSC_PHOTO_TILES =
  'https://wmts.nlsc.gov.tw/wmts/PHOTO2/default/GoogleMapsCompatible/{z}/{y}/{x}';

/**
 * ABOUT THE VISIBLE RECTANGLES — investigated, and deliberately not fixed.
 *
 * Zoom in around 向天湖 and a bright rectangular block sits inside darker imagery. It is
 * in NLSC's data, not in anything this app does: composited over a 4x4 tile grid the
 * block's edges cut straight *through* tile boundaries rather than following them. It is
 * an orthophoto mosaic seam — one aerial survey block flown on a different date, at a
 * different sun angle, dropped in without radiometric balancing. NLSC publishing
 * PHOTO2014 … PHOTO2025 as separate layers is the same fact stated another way.
 *
 * No other NLSC layer avoids it. PHOTO2025 returns byte-identical tiles to PHOTO2;
 * PHOTO2024 is worse (cloud, plus its own block structure); PHOTO_MIX has labels and
 * contours burned into the pixels, which would double up on ours.
 *
 * It cannot be fixed in the renderer either, and the arithmetic is worth keeping so this
 * is not re-tried. Measured either side of the seam, as RGB distance:
 *
 *     raw NLSC                                     83
 *     desaturated (raster-saturation)              86   ← WORSE
 *     brightness range compressed to 70%           58
 *     brightness range compressed to 50%           41
 *     Esri World Imagery, same spot                17
 *
 * Desaturation fails because the difference is luminance, not colour — one block is
 * roughly twice as bright. Brightness compression does help, but it flattens the whole
 * image everywhere to hide one boundary somewhere, and even at half the tonal range it is
 * still 2.5x worse than what balanced commercial imagery gives for free. That is the same
 * trade `smooth.ts` refuses: do not degrade everything to patch one place.
 *
 * Which leaves the vendor question, and the answer is to stay. Esri and Mapbox pay for
 * mosaic balancing and it shows — but their imagery over these mountains is visibly
 * softer than 0.55 m/px, Esri's public tile endpoint is not licensed for production use,
 * and Mapbox costs money and caps caching. The seam is cosmetic; the resolution is
 * functional, and being able to pick out a trail trace and a break in the canopy is the
 * entire reason this mode exists.
 */

/**
 * Imagery is worth requesting far deeper than relief.
 *
 * At 0.55 m/px native, z19 is around the point where it stops adding real detail, and it
 * still answers 200 there. Relief stops at 16 because a smoothed elevation tint gains
 * nothing from another three levels of magnification.
 */
export const NLSC_PHOTO_MAX_ZOOM = 19;

/**
 * Where opaque imagery slots in.
 *
 * Much higher than the relief, because imagery has to *replace* the ground rather than
 * tint it: OSM's landcover greens and water fills painted over a photograph would be
 * both redundant and wrong. So it goes above all of those and below the roads, which is
 * the "hybrid" every mapping app converges on — the photograph carries the ground, the
 * vector layers carry the trail, the paths and the names.
 *
 * Light has one wrinkle worth knowing: `liberty` puts `building` at index 83, *above* the
 * roads, so OSM's grey building fills still draw over the photo. Anchoring above them
 * instead would bury the road and path lines, which is much worse on a hiking map — the
 * lines are the reason to have a vector layer at all. So the footprints stay, mildly
 * redundant over real roofs and almost never present on the ground this app is for. Dark
 * has no such problem: `building` sits at 9, below the anchor, and is covered.
 */
export const SATELLITE_BEFORE_ID = 'tunnel_motorway_link_casing';
export const SATELLITE_BEFORE_ID_DARK = 'road_area_pier';

/**
 * Imagery is never dimmed in light, and only slightly in dark.
 *
 * Unlike the relief there is no argument for fading it: a photograph at half strength is
 * just a worse photograph. Dark gets a small reduction so a daylight aerial does not
 * glare out of a night map, and no more than that.
 */
export const SATELLITE_OPACITY = 1;
export const SATELLITE_OPACITY_DARK = 0.85;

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

/** Credit for the NLSC relief, contours and orthophoto. Their licence requires it on screen. */
export const NLSC_ATTRIBUTION = '地形/影像 © 內政部國土測繪中心';
/** The same credit in English: the National Land Surveying and Mapping Center. */
export const NLSC_ATTRIBUTION_EN = 'Terrain/imagery © NLSC, Ministry of the Interior';

/** Attribution text we must keep visible on the map (OSM requirement). */
export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';

/** Credit for the elevation data behind the hillshade. */
export const TERRAIN_ATTRIBUTION = '地形 © Mapzen / AWS Terrain Tiles';

/**
 * Credit for the bundled trail data, which is built from OpenStreetMap. The ODbL asks
 * for the OpenStreetMap credit and the licence wherever the data is shown. This line
 * already credits OpenStreetMap, so it stands in for OSM_ATTRIBUTION where both would
 * appear — a map never shows the same credit twice.
 */
export const TRAIL_ATTRIBUTION = '© OpenStreetMap contributors (ODbL)';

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
