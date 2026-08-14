# Freeroam — localization → track recording

Implementation spec for the flow in `talan-freeroam-flow.html`. Written against the repo as
it stands: Expo SDK 54, `@maplibre/maplibre-react-native` 11.3, `expo-location` 19.0,
`expo-sqlite` 16.0.

**Free roam is not a separate mode.** It is the case where `referenceTrackId === null`.
Following a predefined trail runs the identical machine with a reference line drawn under
the live one — the 健行筆記 pattern, where verification is visual rather than an alarm.
Building it as one machine avoids a mode switch, a settings decision, and a duplicate screen.

---

## What exists vs. what's missing

| | Status | Where |
| --- | --- | --- |
| Map renders, offline-capable | **Done** | `components/map/components/MapScreen.tsx` |
| Foreground permission ladder | **Done** | `useUserLocation` — incl. `servicesOff` vs `unavailable` |
| Live position watch | **Done** | `watchPositionAsync(High, 5 m / 2 s)` |
| Puck + recenter | **Done** | `<UserLocation animated />`, `cameraRef.flyTo` |
| Settings deep link when blocked | Missing | Banner says "Settings", doesn't open it |
| Instant coarse fix | Missing | No `getLastKnownPositionAsync()` |
| Follow / follow-heading camera | Missing | `MapScreen` auto-centres once, never follows |
| **Background permission** | Missing | Nothing calls `requestBackgroundPermissionsAsync` |
| **Background task** | **Blocked** | `expo-task-manager` not in `package.json` |
| **Foreground service** | **Blocked** | No `expo-location` config plugin in `app.json` |
| **Track storage** | Missing | See the kv-store warning below |
| Recovery after kill | Missing | — |
| Hold-to-confirm button | **Done** | `components/trip/HoldButton.tsx` — reuse for finish |

---

## 0. Native prerequisites

These are native changes. Nothing below runs until `prebuild` + `run:android` happen again.

```bash
npx expo install expo-task-manager expo-battery
```

`app.json` → `expo.plugins`:

```jsonc
[
  "expo-location",
  {
    "isAndroidBackgroundLocationEnabled": true,
    "isAndroidForegroundServiceEnabled": true,
    "isIosBackgroundLocationEnabled": true,
    "locationAlwaysAndWhenInUsePermission":
      "Talan records your track while your phone is in your pocket, and can let a 留守人 see where you are.",
    "locationWhenInUsePermission":
      "Talan shows your position on the trail map."
  }
]
```

`app.json` → `expo.ios.infoPlist`:

```jsonc
{ "UIBackgroundModes": ["location"] }
```

Android 14+ needs `FOREGROUND_SERVICE_LOCATION`; the config plugin adds it when
`isAndroidForegroundServiceEnabled` is set. Then:

```bash
npx expo prebuild --clean --platform android && npx expo run:android
```

> Write the permission strings in both languages the app ships. A hiker reading an English
> "Always Allow" rationale on a 繁體中文 phone is the denial you don't get a second shot at.

---

## 1. Storage — read this before writing any of it

> **Do not persist the track through `expo-sqlite/kv-store`.**
>
> `state/TripContext.tsx` re-serializes the entire `trips` array to one JSON string on every
> change. That is correct for its purpose — the log is capped at `MAX_CHECK_INS = 200`. A
> track is not capped. At 1 Hz, a six-hour hike is ~21,600 points, and rewriting a growing
> JSON blob once per second is quadratic. The app becomes unusable somewhere in hour three,
> on the descent, which is the worst possible time.
>
> Track points need a real table and one `INSERT` per point.

```sql
-- talan.db

create table if not exists track_sessions (
  id            text primary key,          -- device-generated, mirrors the trips convention
  started_at    integer not null,           -- epoch ms
  ended_at      integer,
  status        text not null check (status in ('recording','paused','saved','discarded')),
  reference_id  text,                       -- trail feed id, NULL = free roam
  name          text,
  power_profile text not null default 'standard',

  -- Running totals, denormalised. The live stat bar and the summary must never
  -- scan 20k rows — at 1 Hz that recomputation lands on every frame.
  point_count   integer not null default 0,
  distance_m    real    not null default 0,
  ascent_m      real    not null default 0,
  moving_ms     integer not null default 0,
  last_lat      real, last_lng real, last_alt_m real, last_at integer
);

create table if not exists track_points (
  session_id text    not null references track_sessions(id) on delete cascade,
  seq        integer not null,
  at         integer not null,
  lat        real    not null,
  lng        real    not null,
  alt_m      real,
  acc_m      real,
  speed_ms   real,
  degraded   integer not null default 0,    -- 1 = drawn dashed, excluded from distance
  primary key (session_id, seq)
);

create index if not exists track_points_session_idx on track_points (session_id, at);
```

`status='recording'` surviving a launch **is** the recovery signal. Nothing else is needed to
detect a killed session.

---

## 2. The state machine

```ts
export type CameraMode = 'free' | 'follow' | 'followHeading';
export type PowerProfile = 'precise' | 'standard' | 'saver';

export type FreeroamState =
  | { phase: 'mapReady' }
  | { phase: 'permission'; reason: 'undetermined' | 'denied' | 'blocked' | 'servicesOff' }
  | { phase: 'acquiring'; coarse: LngLat | null }
  | { phase: 'located'; camera: CameraMode }
  | { phase: 'arming'; gate: 'foreground' | 'background' | 'power' | 'oem' }
  | { phase: 'recording'; sessionId: string; quality: 'ok' | 'degraded' }
  | { phase: 'paused'; sessionId: string; by: 'user' | 'auto' }
  | { phase: 'stopping'; sessionId: string }
  | { phase: 'summary'; sessionId: string }
  | { phase: 'recovering'; sessionId: string };
```

`recovering` is entered from app launch, not from `located` — it's the only state with two
possible predecessors and no in-app transition into it.

---

## 3. Phase 0 — Localize

Mostly built. Three additions:

**Coarse fix first.** A cold GNSS lock under canopy is 30–60 seconds. Showing an empty map
for a minute reads as broken.

```ts
const coarse = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 });
if (coarse) showCoarsePuck(coarse);          // dimmed, wide accuracy ring
// then the existing watchPositionAsync takes over
```

**Camera modes.** Repeated taps on recenter cycle `free → follow → followHeading` (Gaia's
pattern). Today `MapScreen` sets `didAutoCenter.current = true` and never follows again —
correct for a planning screen, wrong for a recording one.

**Settings deep link.** When `!permission.canAskAgain`, the banner should call
`Linking.openSettings()`. Right now it tells the user to go to Settings and doesn't take them.

Keep `useUserLocation`'s existing discipline: the map never blocks on a permission, and
`servicesOff` stays a distinct message from `unavailable`.

---

## 4. Phase 1 — Arm

**Ask for background permission here, not at app open.** iOS "Always", requested cold with
no visible reason, is the denial that costs — and it can only be reversed in Settings. At the
moment the user has just pressed Record, the reason is self-evident. Show your own rationale
sheet *before* the system dialog, so a reflexive "no" costs a sheet dismissal rather than the
permission.

| Gate | Check | Fail path |
| --- | --- | --- |
| 1 · foreground | `useForegroundPermissions()` | → Phase 0 permission state |
| 2 · background | rationale sheet → `requestBackgroundPermissionsAsync()` | → `SCREEN_ON_ONLY` |
| 3 · power | `Battery.getBatteryLevelAsync()` < 0.20 | → offer `saver` profile |
| 3b · storage | free space | → warn before a multi-day |
| 4 · OEM | Android + manufacturer in the killer list, once ever | → explainer sheet |

**`SCREEN_ON_ONLY` matters.** If background is declined, still record — via the existing
foreground watch — and state plainly that locking the phone will lose the track. Silently
recording a track that will be full of holes is worse than not recording.

**Gate 4 is Taiwan-specific and not optional.** Xiaomi, OPPO, vivo and HUAWEI kill background
services aggressively regardless of granted permissions; Strava maintains dedicated help
pages per manufacturer. Android share is high in Taiwan. Show a one-time explainer pointing
at the OEM's own battery settings, and remember that it was shown.

Then:

```ts
await db.runAsync(
  `insert into track_sessions (id, started_at, status, reference_id, power_profile)
   values (?, ?, 'recording', ?, ?)`,
  [sessionId, Date.now(), referenceTrackId, profile],
);
await Location.startLocationUpdatesAsync(TRACK_TASK, POWER[profile]);
```

---

## 5. Phase 2 — Record

### The task

`TaskManager.defineTask` must be called at module top level, and the module must be imported
before the task can fire — import it from `app/_layout.tsx`.

```ts
// lib/tracking/task.ts  — imported for side effects from app/_layout.tsx
import * as TaskManager from 'expo-task-manager';
import * as Location from 'expo-location';

export const TRACK_TASK = 'talan.track.v1';

TaskManager.defineTask(TRACK_TASK, async ({ data, error }) => {
  if (error) return;
  // Deferred updates deliver a BATCH. This is an array, not a point.
  const { locations } = data as { locations: Location.LocationObject[] };
  await appendPoints(locations);   // one INSERT each + one running-stats UPDATE
});
```

Two things people get wrong here:

1. **`locations` is an array.** As soon as `deferredUpdates*` is set, Android batches. Code
   written against a single point silently drops most of the track.
2. **The task may run in a headless JS context** with no React tree. `appendPoints` must own
   its own database handle and must not touch context or component state.

### Power profiles

| | `precise` | `standard` (default) | `saver` |
| --- | --- | --- | --- |
| `accuracy` | `BestForNavigation` | `High` | `Balanced` |
| `timeInterval` | 1 s | 3 s | 30 s |
| `distanceInterval` | 5 m | 10 m | 25 m |
| `deferredUpdatesInterval` | — | 15 s | 60 s |
| `deferredUpdatesDistance` | — | 20 m | 50 m |
| Use for | 溯溪, short technical | everything | battery < 20%, multi-day |

Android also needs `foregroundService: { notificationTitle, notificationBody, notificationColor }`.
iOS: `showsBackgroundLocationIndicator: true`, `activityType: Location.ActivityType.Fitness`,
`pausesUpdatesAutomatically: false` — iOS's own auto-pause will stop a slow ascent.

> Taiwan's flagship routes — 嘉明湖, 奇萊主北, 南湖 — are 2–4 days off-grid. Continuous
> high-accuracy GNSS flattens a phone in 8–12 hours. Offer the profile, show a projection,
> and be honest about it: Hikingbook ships an explicit battery warning and users respect it.

### Point filtering

| Constant | Value | Why |
| --- | --- | --- |
| `ACC_WARN_M` | 30 | widen and tint the accuracy ring |
| `ACC_DEGRADED_M` | 50 | mark `degraded=1`, exclude from distance |
| `FIX_STALE_MS` | 60 000 | no fix this long → `quality: 'degraded'` |
| `MIN_MOVE_M` | 4 | below this it's jitter; a stationary phone accumulates km overnight |
| `MAX_SPEED_MS` | 8 | above this it's a multipath teleport; keep the point, mark degraded |
| `AUTOPAUSE_SPEED_MS` | 0.5 | — |
| `AUTOPAUSE_HOLD_MS` | 90 000 | — |
| `ALT_SMOOTH_N` | 5 | median window before summing ascent |
| `ASCENT_HYSTERESIS_M` | 3 | ignore smaller deltas |

**Auto-pause should default to OFF for hiking.** A slow scramble is not a rest. It is the
single most-complained-about recording behaviour in Strava's own community forums, and their
context is cycling, where standing still genuinely means stopped.

**Ascent needs smoothing.** `useUserLocation` already documents that GNSS altitude carries
tens of metres of error. Summed raw, a flat walk reports 200 m of climb and the number
becomes a joke.

### DEGRADED is a visible state

Draw degraded segments dashed and amber, with an honest gap where there was no fix at all.

This is the **溯溪 case**. A wet phone in a narrow gorge gets multipath reflection off both
walls; the fix will wander across the ridge. A confident solid line through terrain the user
never walked is worse than a visible gap — it's the kind of thing that gets a track uploaded,
shared, and followed by someone else.

### Layout

Map **and** stats on screen simultaneously. Strava rebuilt its Record screen in 2025
specifically because forcing users to switch between them was the top complaint — and their
2024 data showed roughly three in four users press Record in the app rather than on a watch.
Don't ship a map view and a stats view.

---

## 6. Phase 3 — Finish

Reuse `HoldButton` for finish. It exists, and a tap-to-stop sitting next to a tap-to-pause
loses tracks when hands are cold and the screen is wet.

```
hold → stopLocationUpdatesAsync → drop foreground service → flush → stats → SUMMARY
```

Summary shows distance, moving vs. elapsed, ascent, max altitude, and the drawn line.
Name defaults to the reference trail's name if one was loaded, otherwise the place + date.

**Save must not block on the network.** Write `status='saved'` locally and sync
opportunistically — same discipline as `useTripSync`, where local storage stays the source of
truth and the sync never reads back.

**Discard is two-step, always.** It's unrecoverable and someone will hit it at a trailhead in
the rain.

---

## 7. Recovery

Expo's docs are explicit: **background location stops if the user terminates the app, and
Android will not restart it.** Add OEM task-killers and a swipe from the recents list and
mid-recording death is a weekly event, not an edge case.

```ts
// app/_layout.tsx, on mount
const open = await db.getFirstAsync(
  `select * from track_sessions where status in ('recording','paused') limit 1`
);
if (open) present(<RecoverSheet session={open} />);
```

> "A recording from 3 h ago wasn't finished — 8.2 km logged."
> **Resume** · **Save what's here** · **Discard**

Resume re-arms the service and keeps appending; the gap stays visible in the line rather than
being interpolated away. Also call `Location.hasStartedLocationUpdatesAsync(TRACK_TASK)` on
resume — the service can outlive the UI, and starting a second one duplicates every point.

**This prompt is the feature.** It is the difference between "the app lost my hike" and "the
app caught it."

---

## 8. Build order

1. **Native** — deps, config plugin, `prebuild`, `run:android`. Verify the foreground-service
   notification appears at all before writing any logic.
2. **Storage** — the two tables, `appendPoints`, running-stat updates. Unit-test with 20k
   synthetic points and assert insert time stays flat.
3. **Task** — `lib/tracking/task.ts`, imported from `_layout`. Log-only at first; confirm
   points arrive with the screen off and the app backgrounded.
4. **Hook** — `useTrackRecorder`, the machine above.
5. **Record screen** — map + stats together, hold-to-finish.
6. **Recovery sheet** — in `_layout`.
7. **Summary + save.**
8. **Phase 0 polish** — coarse fix, camera modes, Settings deep link.

Recovery before summary is deliberate: you will kill the app a hundred times during step 3–5,
and the recovery path is what makes that survivable.

---

## 9. Field test matrix

Emulators will not catch any of these.

| Test | Pass condition |
| --- | --- |
| Lock phone, walk 30 min | Track continuous, no gap at the lock |
| Swipe app from recents mid-record | Recovery prompt on relaunch, points intact |
| Airplane mode for a whole hike | Full track, zero errors — this is the normal case |
| Location denied at launch | Map fully usable; Record explains itself and doesn't crash |
| 6 h+ session | UI still responsive, stat bar still updates *(the kv-store trap)* |
| Dense canopy / gorge | DEGRADED appears **and clears**; no line across the ridge |
| Phone stationary 1 h | Distance does not grow |
| Battery 100% → drain per hour | Measured for each profile, shown honestly in the UI |
| Xiaomi / OPPO device | OEM sheet appears once; track survives a screen-off hour |

---

## Open decisions

1. **Does recording arm the 留守人 loop?** The GPS stream is already there and
   `trip_checkins` accepts nullable coordinates. A "tell someone" toggle at Gate 2 would give
   you the differentiator for close to free.
2. **Auto-pause default** — I'd ship it off for hiking, on for the run/bike sport types if
   those exist in v1.
3. **Multi-day sessions** — does a session survive a night at 三叉營地 with the phone off, or
   does it become "day 2"? Hikingbook supports multi-day explicitly. Decide before the schema
   ships, because it changes whether `track_sessions` needs a segment table.
