# Talan 踏嵐

An outdoor companion app for Taiwan's hiking, camping, and river-tracing (溯溪) community.

Talan pairs trail discovery with a trip-safety loop: you plan a route, nominate a 留守人
(stay-behind contact), download an offline pack, and check in from the trail so someone
knows you came back.

Built with Expo (SDK 54) and expo-router, targeting iOS, Android, and web.

Maps are Mapbox (Outdoors and Satellite) with Taiwan's NLSC relief, contours and
orthophoto layered over them where that data is better — see `MAP_STACK.md` for why the
app moved off MapLibre/OpenFreeMap and what the trade-offs were.

## Running it

The app renders real maps through `@rnmapbox/maps`, which is a native module.
**Expo Go cannot load it** — you need a development build.

### Mapbox tokens (do this first, or the build fails)

Two tokens, and they are not interchangeable. Both are free — create a Mapbox account and
make them at <https://account.mapbox.com/access-tokens/>.

**1. The public token** (`pk.…`), for the app at runtime. Put it in `.env` at the repo
root — the file is gitignored and each of us keeps our own:

```
EXPO_PUBLIC_MAPBOX_TOKEN=pk.your_token_here
```

Your default public token works. `EXPO_PUBLIC_*` values are compiled into the binary and
are meant to be public — restrict it by app signature in the dashboard rather than by
hiding it.

**2. The secret download token** (`sk.…`), which only lets Gradle fetch the Mapbox Android
SDK at build time. Create a new token with the **`DOWNLOADS:READ`** scope ticked, and put
it in your **user-level** Gradle properties — never in this repo:

```bash
mkdir -p ~/.gradle && printf 'MAPBOX_DOWNLOADS_TOKEN=sk.your_token_here\n' >> ~/.gradle/gradle.properties
```

On Windows that file is `C:\Users\<you>\.gradle\gradle.properties`. Without it the build
fails with a 401 while resolving `com.mapbox.maps:android`.

### Build

```bash
npm ci
npx expo prebuild --platform android
npx expo run:android
```

That produces and installs a dev client. After the first build, JS changes fast-refresh
against it as usual and only native changes need another `run:android`. `android/` and
`ios/` are generated and gitignored (CNG), so `prebuild` is expected on a fresh clone.

`npx expo start --web` still works for layout work, but any screen with a map will be
missing it.

```bash
npm run lint
npx tsc --noEmit
```

## Layout

| Path | What lives there |
| --- | --- |
| `app/` | Screens, file-based routing (`expo-router`) |
| `app/(tabs)/` | The five tabs: Home, Trips, Camera, Learn, Profile |
| `app/trip/` | Trip wizard (route → contact → download → confirm), plus `[id]` and `complete` |
| `app/choosing.tsx` | Trail picker — map backdrop with a 3-state draggable sheet |
| `components/` | Shared UI, grouped by feature (`choosing/`, `trip/`, `ui/`) |
| `components/map/` | Vendored offline-map feature — import only from its `index.ts` |
| `theme/` | Design tokens and the type scale |
| `state/` | React contexts (theme, trip, chrome) |
| `hooks/` | Cross-cutting hooks (colour scheme, basemap style, map label language, a trail in the app's language) |
| `i18n/` | UI strings — `en` is canonical, `zh` (繁體中文) must match its shape |
| `data/trails.ts` | Bridges the bundled trail catalogue to the app's `Trail` shape |
| `data/mock.ts` | Stand-in data for everything the catalogue does not cover |
| `data/trail-id-registry.json` | App trail id → OSM objects; keeps ids stable across rebuilds |
| `data/source/` | Build inputs, never bundled: the agency export (id crosswalk) and, under `osm/` (gitignored), the OSM extract and DEM cache |
| `scripts/build-osm-trails.mjs` | Builds `assets/data/trails.json` + `TrailFacilityList.json` from OpenStreetMap (`npm run trails`) |
| `scripts/osm/`, `scripts/osm-trails.config.json` | The build's modules, and every threshold it uses |
| `scripts/osm-english.json` | Glossary, spellings and manual translations for the English names |
| `scripts/prepare-trails.mjs` | The previous agency-feed build, kept as `npm run trails:agency` |

## Data

The trail catalogue — names, geometry, facilities — is built from **OpenStreetMap**
(Geofabrik's Taiwan extract; main island and outlying islands only) and bundled with the
app, so the picker, every route line and every facility work with no network. About
2,160 trails ship; `updated` in `assets/data/trails.json` is the OSM snapshot they came from.

| Field | Where it comes from |
| --- | --- |
| `name`, `alt` | OSM `name`; `alt` adds `alt_name`, `official_name`, `old_name` and the 台/臺 twin of each, so either spelling finds a trail |
| `en` | English name — see [English](#english) below |
| `geom` | The trail's OSM ways stitched into one line (plus branches), simplified to 8 m; **coordinates[0] is the trailhead** |
| `lengthM` | Geodesic length of the de-duplicated, full-resolution trail |
| `heightM` | Highest point, sampled every 30 m from AWS Terrain Tiles — never null; a trail without one is not shipped |
| `place` | County + township of the trailhead, from OSM admin boundaries; its English is in the file's `places` table |
| `desc`, `descEn` | OSM `description`, only where there is a real one, and its English |
| `minutes` | Always null — OSM has no walking times and the app does not estimate one |

**Nothing in the UI shows a figure the source does not carry.** The one computed value is
difficulty, estimated from length and high point and labelled as an estimate everywhere it
appears — see `estimateDifficulty` in `data/trails.ts`.

### Rebuilding

```bash
npm run trails          # download the extract if needed, build, write assets + registry
npm run trails:check    # validate what the app will read
npm run trails:test     # unit tests for the English name generator
```

The first run downloads the Geofabrik extract (~330 MB) and ~1,100 DEM tiles (~47 MB)
into `data/source/osm/`; later runs use the cache (`-- --refresh` fetches a newer
extract). A build takes about three minutes. It refuses to write assets if a seeded trip's
trail stops resolving or the output passes the 3 MB budget. `npm run trails:discover`
re-profiles the extract and writes a candidate/crosswalk report with preview GeoJSON.

### What counts as a trail

Every threshold lives in `scripts/osm-trails.config.json`. In short:

- **Candidates** are `type=route` relations with `route=hiking|foot`, and named
  `highway=path|footway|steps|track` ways joined into trails by name and connectivity
  (pieces of one trail up to 300 m apart are joined). Neither `highway=path` nor
  `sac_scale` is required — many Taiwanese mountain trails are `footway`, and `sac_scale`
  is on under 2% of these ways.
- **Excluded:** sidewalks and crossings, `access=no|private`, abandoned/disused/proposed
  ways; relations mostly on roads (千里步道); container relations (their sections ship
  instead); named ways under 500 m and relations under 200 m; alley, numbered-road and
  farm-road names; tracks without a trail word in the name; generic names that recur
  across counties (保線路, 艱難路線); anything outside Taiwan's county boundaries.
- **No duplicates:** variant relations of one trail collapse into one entry, a relation
  absorbs same-named loose pieces of itself, and a parent relation never swallows its
  sections.
- **Trailhead:** a `highway=trailhead` node at one end; else the relation's `from`/`to`;
  else the end nearer a road or car park; else the lower end. Overrides go in the config.

### English

The app shows the catalogue in the language picked in Settings: trail names, places,
facility labels, and the basemap's own labels (Mapbox `localizeLabels`, `en` / `zh-Hant`).
In English a trail's Chinese name sits beneath the English on trail rows and the route
step, because it is what the signs say.

OSM has English for about 7% of these trails, so the build supplies the rest:

- **Trails:** a manual name by id in `scripts/osm-english.json`, else OSM's `name:en`, else
  generated the way Taiwan writes place names — the proper part in Hanyu Pinyin, the
  generic part translated: 挑硫古道 → Tiaoliu Historic Trail, 大霸尖山登山步道 → Dabajian
  Mountain Hiking Trail. County and township spellings come from OSM (淡水 → Tamsui), and
  Traditional names are read through their Simplified twin so polyphones come out right.
- **Places:** OSM's county and township `name:en`, with the type spelt out ("Datong
  Township, Yilan County").
- **Facilities:** one English name per distinct Chinese one. A name romanised with nothing
  translated leads with the facility's type: "Viewpoint (…)".
- **Descriptions:** `description:en`, else a manual translation in `osm-english.json`,
  keyed by id *and* the Chinese it translates — when OSM's Chinese changes, the build drops
  the stale English and lists it in the report.

The glossary, suffix rules, curated spellings and per-character readings all live in
`scripts/osm-english.json`; every generated name is listed beside its Chinese in
`data/source/osm/build/english-names.tsv` for review. `trails:check` fails on any trail,
place or facility without English.

### Trail ids

App ids live on devices, in Supabase and inside trip snapshots, so they never change
meaning. A trail that matches one of the old Forestry Agency trails (geometry first, then
name; confident matches only) keeps that `Trail_…` id; everything else gets
`osm_r<relation>` / `osm_w<way>`. `data/trail-id-registry.json` records each id's OSM
objects and is reused on every rebuild, so ids survive OSM renumbering; rows are never
deleted, so an id is never handed to a different trail. `data/source/TrailList.json` (the
agency export) is kept only for that crosswalk and is never bundled.

## Attribution

Both of these are licence obligations, not courtesies, and both are rendered in-app:

- Basemap tiles are OpenStreetMap-derived, served by [OpenFreeMap](https://openfreemap.org).
  ODbL requires the credit to be visible on the map itself.
- Trail data is © OpenStreetMap contributors under the
  [ODbL](https://opendatacommons.org/licenses/odbl/), which requires the credit and the
  licence to be visible where the data is shown. `TRAIL_ATTRIBUTION` carries both and
  stands in for the plain OpenStreetMap line, so the credit is not printed twice.

See `OSM_ATTRIBUTION` / `TRAIL_ATTRIBUTION` in `components/map/constants.ts`.

## Design system

**Never hardcode a color, size, or radius in a component.** Everything comes from `theme/`.

### Color

`theme/tokens.ts` defines two palettes with identical keys — `lightColors` (daylight, the
outdoor default) and `darkColors` (night and camp). Read the active one with `useColors()`:

```tsx
import { makeStyles } from '@/state/ThemeContext';

const useStyles = makeStyles((c) => ({
  card: { backgroundColor: c.card, borderColor: c.line, borderWidth: 1 },
  title: { color: c.tprim },
}));

export function TrailCard() {
  const styles = useStyles();
  return <View style={styles.card} />;
}
```

`makeStyles` replaces a module-level `StyleSheet.create` — keep the call in the same place
and the sheet rebuilds when the palette changes.

Every text token meets WCAG AA (≥4.5:1) against `bg` and `card` in its own palette. If you
add a token, check it — `tmut` previously shipped at 3.75:1 while carrying most of the
app's small print.

A static `colors` export still points at the dark palette so unmigrated files keep
compiling. Prefer `useColors()` in anything new or edited.

### Type

`theme/typography.ts` exports the scale. Use a token, not a raw `fontSize`:

```tsx
import { type } from '@/theme/typography';

<Text style={[type.heading, { color: c.tprim }]}>奇萊主北</Text>
```

`display` · `title` · `heading` · `body` · `label` · `caption` · `overline`, plus `mono`
variants for values that must stay column-aligned and be read aloud in a hurry — GPS
coordinates, countdowns, elevations. **12px is the floor**; the app is meant to be usable
by all ages and in bad light.

### Fonts

Only Manrope (Latin) is bundled. Manrope has no CJK glyphs and React Native has no
per-glyph fallback, so mixed strings like "Start trip 開始" render Latin in Manrope and let
the OS substitute its own CJK face (PingFang TC / Noto Sans CJK). The `fonts.cjk*`
constants are **not loaded** by default — add them to the `useFonts()` map in
`app/_layout.tsx` before using them.

## Conventions

- User-facing copy goes in `i18n/strings.ts`, never inline in JSX. `zh` is typed against
  `en`, so a missing key is a compile error.
- Chinese text is denser than English — layouts must not assume a string length.
- Interactive elements need `accessibilityRole` and `accessibilityLabel`; anything under
  44pt needs `hitSlop`.
- Read the versioned Expo docs at <https://docs.expo.dev/versions/v54.0.0/> before reaching
  for an SDK API. See `AGENTS.md`.

## Status

Working end to end: trail discovery over the real feed, the trip wizard, saved trips
(persisted with `expo-sqlite/kv-store`), the active-trip check-in loop with real GPS, and
the post-trip screen. Maps are real everywhere except the trail picker's backdrop, which
is still the drawn placeholder.

**There is no backend.** Trips live on the device only, and nothing is sent to a 留守人 —
the active-trip screen says so rather than implying otherwise. Supabase is the next piece:
trips, check-ins, and a share token for the stay-behind contact's tracking page, syncing on
top of local storage rather than replacing it, because an app whose promise is working
without signal cannot make trip state depend on a network read.

Camera and Profile are stubs. The weather card is illustrative and marked "Sample" until a
CWA feed lands.

## Credits

Talan is a group project. This repo builds on:

- [RichardKesumah/Talan_Frontend](https://github.com/RichardKesumah/Talan_Frontend) — the
  original Expo port of the prototype.
- [Limardi/talan_features](https://github.com/Limardi/talan_features) — the offline-map
  feature (`components/map/`) and the Taiwan trail dataset, vendored here and adapted from
  SDK 56 to SDK 54.
