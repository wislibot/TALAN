# Building the record screen "like Strava"

Reading this as the **record experience**, not the whole app shape — the social/feed half of
"like Strava" is argued in `V1_SCOPE.md` and I'd still push back on it. This document is the
Freeroam record screen: the layer above the state machine in `FREEROAM_RECORDING_FLOW.md`.

---

## The finding: you already built Strava's chassis

Strava's record screen is a full-screen map with a **draggable multi-height bottom sheet**
over it. `app/choosing.tsx` is already exactly that:

```ts
type SheetState = 'peek' | 'half' | 'full';
const SHEET_RATIO = 0.92;
const PEEK_VISIBLE = 112;

const snapFor = (state) =>
  state === 'peek' ? sheetH - PEEK_VISIBLE
: state === 'half' ? sheetH * 0.46
:                    sheetH * 0.03;

// pan + tap-to-cycle, resolved with Gesture.Exclusive
const grabberGesture = Gesture.Exclusive(pan, tap);
```

Reanimated shared values, gesture-handler pan with snap thresholds measured from the sheet's
top edge, tap-to-cycle on the grabber, `runOnJS` to settle state. That is the whole
interaction. **The record screen is `choosing.tsx` with live stats where the trail list is.**

Don't rebuild it. Extract the sheet into `components/ui/DraggableSheet.tsx` and have both
screens consume it — the comment in `choosing.tsx` about a third gesture recogniser
misfiring with cold hands applies verbatim to the record screen, and you want that reasoning
in one place.

### Sheet height → record state

| Height | Contents | When |
| --- | --- | --- |
| **peek** (112pt) | One primary stat + the Start / Pause control | Default while recording — map maximally visible, which is the point |
| **half** | Full stat grid: distance, elapsed, moving, ascent, altitude, pace | Glance at a junction |
| **full** | Settings: auto-pause, audio cues, keep-screen-on, power profile, 留守人 | Set once before starting |

Strava reaches the same three tiers by different means (a minimize icon top-right, swipe-down
on stats, tap-stats-to-expand). One draggable sheet with three snaps is cleaner and you've
already shipped it.

---

## What "like Strava" decomposes into

| Layer | What Strava does | For Talan |
| --- | --- | --- |
| Map + multi-height sheet | Full-screen map, sheet over it | **Copy** — already built |
| Map **and** stats visible together | The core of their 2025 redesign; forcing a switch was the top complaint | **Copy** |
| One-tap Start | Big button, bottom centre, sport selector immediately adjacent | **Copy** |
| GPS accuracy as a halo | "a halo around your location, indicating accuracy" | **Copy** — better than a number nobody parses |
| Live Elevation | Current elevation + total gain/loss, added *specifically* for hiking and trail running | **Copy** — for Taiwan this is the primary stat, not pace |
| Audio cues | Spoken start/stop/pause and splits | **Copy, re-target** — see below |
| Beacon | Live location to up to 3 contacts | **Adapt → this is your 留守人** |
| Auto-pause | Available, widely used | **Copy the toggle, flip the default off** |
| Exit is a down-arrow | Not a back gesture | **Copy** — a swipe must never leave a recording |
| Segments / leaderboards | The original 2009 product | **Reject** — a Taiwanese hiker does 嘉明湖 once, not 200 times |
| Kudos feed | Person-centred | **Reject** — see `V1_SCOPE.md` |
| Save → upload | Assumes signal at save time | **Reject** — you're offline-first, and that's the point |

---

## The four Strava details worth copying precisely

**1. Accuracy as a halo, not a number.** Strava draws GPS strength as a ring around the puck.
You already have `accuracyMeters` in `useUserLocation` and it's currently unused in the UI.
Scale the ring radius to it — a fix nobody can trust should *look* untrustworthy.

**2. Exit is an explicit down-arrow.** Strava puts a down-arrow top-left rather than relying
on a back gesture. On a recording screen this matters more than it does for them: set
`gestureEnabled: false` on the route so an edge swipe can't dismiss an active recording.

**3. Stats tap-to-expand.** Tapping the collapsed stat opens the full grid. Free — it's the
`cycle()` you already wrote.

**4. Audio cues, re-targeted.** Strava announces splits. Hiking doesn't care about splits;
it cares about *"you have left the track"*, *"GPS lost"*, *"battery 15%, switching to power
saver"*. Same mechanism, and it's worth more here than it is to them, because a hiker's phone
is in a pocket under a rain shell. `expo-speech` — announce state changes, not pace.

---

## Where copying Strava will hurt you

**Auto-pause.** Ship the toggle, default it **off** for hiking. Strava's context is cycling,
where stationary genuinely means stopped. On a scramble at 3,000 m a slow section is not a
rest, and a track that silently stops recording during the hardest hour is worse than useless.

**Battery assumptions.** Strava is designed around a 1–3 hour effort. 嘉明湖 is two days,
南湖 is four. Their record screen has no concept of a power profile because it doesn't need
one. Yours does — surface it in the sheet's `full` state, and project remaining hours.

**Save assumes a network.** Strava's flow is finish → save → upload. Yours must be finish →
save **locally, done** → sync whenever. `useTripSync` already establishes this discipline:
local storage is the source of truth and the sync never reads back. Keep it.

**溯溪 has no Strava equivalent.** No mainstream recorder handles multipath in a slot canyon,
because none of them have to. The DEGRADED state in the flow spec is yours to invent.

---

## Component map

```
app/(tabs)/freeroam.tsx           ← the screen
components/ui/DraggableSheet.tsx  ← EXTRACT from choosing.tsx, share both ways
components/record/
  RecordSheet.tsx                 ← the 3 heights
  StatGrid.tsx                    ← distance / elapsed / moving / ascent / alt
  PrimaryStat.tsx                 ← the peek-height single stat
  StartButton.tsx                 ← start / pause / resume
  SportPicker.tsx                 ← 健行 · 溯溪 · 露營  (adjacent to Start, Strava's placement)
  GpsHalo.tsx                     ← accuracy ring on the puck
  LiveTrackLayer.tsx              ← MapLibre ShapeSource, solid + dashed degraded
  RecoverSheet.tsx                ← the killed-session prompt
lib/tracking/
  task.ts  db.ts  stats.ts  profiles.ts  useTrackRecorder.ts
```

Reuse without changes: `HoldButton` (finish — `HOLD_MS` 1600 with haptic ticks at 0.35/0.7 is
already tuned), `MapControls`, `RouteLayer` (reference track), `Toast`, `makeStyles`/`type`.

---

## Screen skeleton

```tsx
export default function FreeroamScreen() {
  const { state, start, pause, resume, finish } = useTrackRecorder();
  const recording = state.phase === 'recording' || state.phase === 'paused';

  return (
    <View style={styles.root}>
      <MapLibreMap style={StyleSheet.absoluteFill} mapStyle={styleUrl}>
        <Camera ref={cameraRef} followUserLocation={camera !== 'free'}
                followUserMode={camera === 'followHeading' ? 'compass' : 'normal'} />
        {referenceTrack ? <RouteLayer track={referenceTrack} /> : null}
        {recording ? <LiveTrackLayer sessionId={state.sessionId} /> : null}
        <UserLocation animated>
          <GpsHalo accuracyM={accuracyMeters} />
        </UserLocation>
      </MapLibreMap>

      {/* Strava's placement: exit top-left, map controls right, sheet below */}
      <ExitButton onPress={...} />
      <MapControls onRecenter={cycleCamera} /* free → follow → followHeading */ />

      <DraggableSheet state={sheetState} onChange={setSheetState}
                      peekVisible={recording ? 132 : 112}>
        {sheetState === 'peek'  && <PrimaryStat … />}
        {sheetState === 'half'  && <StatGrid … />}
        {sheetState === 'full'  && <RecordSettings … />}

        {!recording
          ? <StartButton onPress={start} sport={sport} onSport={setSport} />
          : <HoldButton label={s.record.finish} hint={s.record.finishHint}
                        tone="danger" onComplete={finish} />}
      </DraggableSheet>
    </View>
  );
}
```

Two notes. `LiveTrackLayer` must read from SQLite and feed MapLibre a `ShapeSource` — do
**not** hold 20k points in React state; re-render cost will kill the frame rate before the
storage does. Decimate for display (Douglas–Peucker at the current zoom), keep every point on
disk. And `peekVisible` grows slightly while recording so the primary stat and the finish
button both clear the touch-target floor with gloves on.

---

## Order

1. Extract `DraggableSheet` from `choosing.tsx`, verify `choosing` still behaves.
2. Static record screen — sheet, stat grid, start button. No GPS. Pure layout.
3. Native prerequisites (`FREEROAM_RECORDING_FLOW.md` §0), then wire the machine in.
4. `GpsHalo` + `LiveTrackLayer`.
5. Audio cues and the power profile in the `full` sheet.
6. 留守人 toggle at the arming gate — the Beacon equivalent, and the reason any of this is
   different from Strava.

Steps 1–2 need no `prebuild` and no device, so the screen can be built and reviewed on web
while the native work lands.
