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
| `hooks/` | Cross-cutting hooks (colour scheme, basemap style) |
| `i18n/` | UI strings — `en` is canonical, `zh` (繁體中文) must match its shape |
| `data/trails.ts` | Bridges the real Taiwan trail feed to the app's `Trail` shape |
| `data/mock.ts` | Stand-in data for everything the feed does not cover |
| `data/source/` | Raw open-data export; build-time input, never bundled |
| `scripts/prepare-trails.mjs` | Trims that export into `assets/data/trails.json` (−43.5%) |

## Data

Trail names, geometry, length, high point and facilities are real, from Taiwan's Forestry
and Nature Conservation Agency open-data feed (provider `A15010000H` on data.gov.tw). 202
trails are bundled, so the picker and every route line work with no network.

**Nothing in the UI shows a figure the source does not carry.** A trail with no published
walking time omits the row rather than estimating one; unlocated trails omit the location
line. The one exception is difficulty, which is computed from length and high point — the
feed's `TrailClass` field looks like a difficulty scale and is not one (class 0 contains
嘉明湖 at 3,603 m; class 2 contains 350 m coastal boardwalks) — and it is labelled as an
estimate everywhere it appears. See `estimateDifficulty` in `data/trails.ts`.

To refresh the dataset, replace `data/source/TrailList.json` with a new export and run:

```bash
node scripts/prepare-trails.mjs
```

## Attribution

Both of these are licence obligations, not courtesies, and both are rendered in-app:

- Basemap tiles are OpenStreetMap-derived, served by [OpenFreeMap](https://openfreemap.org).
  ODbL requires the credit to be visible on the map itself.
- Trail data is © 林業及自然保育署, released under Taiwan's Open Government Data License,
  which requires attribution to the source.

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
