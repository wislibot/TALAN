# Talan 踏嵐

An outdoor companion app for Taiwan's hiking, camping, and river-tracing (溯溪) community.

Talan pairs trail discovery with a trip-safety loop: you plan a route, nominate a 留守人
(stay-behind contact), download an offline pack, and check in from the trail so someone
knows you came back.

Built with Expo (SDK 54) and expo-router, targeting iOS, Android, and web.

## Running it

```bash
npm ci
npx expo start
```

Then pick a target from the CLI — development build, Android emulator, iOS simulator, or
Expo Go. `npx expo start --web` is the fastest loop for visual work.

```bash
npm run lint
npx tsc --noEmit
```

## Layout

| Path | What lives there |
| --- | --- |
| `app/` | Screens, file-based routing (`expo-router`) |
| `app/(tabs)/` | The four tabs: Home, Camera, Learn, Profile |
| `app/trip/` | Trip setup wizard: route → contact → download → confirm, plus active |
| `app/choosing.tsx` | Trail picker — map backdrop with a 3-state draggable sheet |
| `components/` | Shared UI, grouped by feature (`choosing/`, `trip/`, `ui/`) |
| `theme/` | Design tokens and the type scale |
| `state/` | React contexts (theme, trip, chrome) |
| `i18n/` | UI strings — `en` is canonical, `zh` (繁體中文) must match its shape |
| `data/mock.ts` | Stand-in data; there is no backend yet |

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

Home, Learn, the trail picker, and the trip wizard are built against mock data. Camera and
Profile are stubs. There is no backend — `data/mock.ts` is the source of truth for now.
