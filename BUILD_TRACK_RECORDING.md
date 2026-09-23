# Build brief — track recording (Freeroam v1)

Implementation brief for Claude Code. Everything here is decided. Do not re-open the design;
if something genuinely blocks, stop and ask rather than substituting your own approach.

---

## What you are building

Three things, and nothing else:

1. **Render the map and localize the user** — puck, accuracy halo, follow modes
2. **Track where the user goes** — background GPS recording that survives a pocketed phone
3. **Save the finished track** — local summary, no network required

Everything works offline. No account, no backend, no network call on any path.

---

## Read first

| File | What it gives you |
| --- | --- |
| `AGENTS.md` | **Non-negotiable.** Read the versioned Expo SDK 54 docs before writing SDK code |
| `README.md` | Repo layout, design-system rules, data discipline |
| `FREEROAM_RECORDING_FLOW.md` | Schema, thresholds, Expo config, field-test matrix |
| `STRAVA_RECORD_PATTERN.md` | Record-screen UI pattern and component map |
| `docs/flowchart.html` | The decision path (diagram) |
| `docs/pipeline.html` | What happens to the data (diagram) |
| `docs/system-flow.html` | Who calls whom (diagram) |

The `.md` files are authoritative. The `.html` diagrams are reference.

Also read before touching them: `components/map/hooks/useUserLocation.ts`,
`app/choosing.tsx` (the draggable sheet), `components/trip/HoldButton.tsx`,
`state/TripContext.tsx` (for the persistence pattern to *avoid* — see traps).

---

## Decisions already made

**Do not substitute alternatives for these.**

1. **Point quality is boolean flags, not segments.** Each point carries `moving` and `valid`.
   No segment table. GPX `trkseg` gets reconstructed from `moving` runs at export time.
   Rationale: a boolean is recomputable when the algorithm improves; a segment boundary baked
   in at record time is permanent. This is what Strava does.
2. **SQLite tables, not `expo-sqlite/kv-store`.** See traps.
3. **Raw points are immutable.** Never smoothed in place, never updated, never deleted.
   Derived values (`distance`, `ascent`, `moving`) are replaceable.
4. **Aggregation is incremental**, onto the session row, as points arrive. Never on save,
   never on read.
5. **The UI polls SQLite at 1 Hz** while the screen is focused. Not a change listener —
   SQLite change hooks are per-connection and will not cross into the task's context.
6. **Starting a recording stops the foreground watch.** One GPS consumer. The background
   task feeds both the line and the puck.
7. **Free roam is `reference_track_id IS NULL`.** Build the column now; route-following is
   out of scope.
8. **Recovery ships in this scope.** It is not optional — see Phase 5.

---

## Traps — each of these has already bitten someone

**Persistence.** `state/TripContext.tsx` re-serializes the whole trips array to one JSON
string on every change. That is correct there (`MAX_CHECK_INS = 200`) and **quadratic for a
track**. At 1 Hz a six-hour hike is ~21,600 points; the app dies around hour three. Track
points get a real table and one `INSERT` per point.

**The task receives an array.** `data.locations` is `LocationObject[]`, not a single object.
Once `deferredUpdates*` is set, Android coalesces. Code written for one point silently drops
most of the track.

**Two JS contexts.** The React tree and the TaskManager context share no memory. The task
must open its **own** DB handle and must not touch React state, context, or hooks. SQLite is
the only handoff.

**Background location dies with the app.** Expo's docs are explicit: it stops on termination
and Android will not restart it. `status='recording'` surviving a launch is the recovery
signal.

**The service can outlive the UI.** Before resuming, call
`hasStartedLocationUpdatesAsync(TRACK_TASK)`. Starting a second one duplicates every point.

**GNSS altitude is noisy.** Tens of metres of error is normal — `useUserLocation` already
documents this. Median-smooth over 5 points with 3 m hysteresis before summing ascent, or a
flat walk reports 200 m of climb.

---

## Schema

```sql
create table if not exists track_sessions (
  id            text primary key,
  started_at    integer not null,
  ended_at      integer,
  status        text not null check (status in ('recording','paused','saved','discarded')),
  reference_track_id text,
  name          text,
  point_count   integer not null default 0,
  distance_m    real    not null default 0,
  ascent_m      real    not null default 0,
  moving_ms     integer not null default 0,
  last_lat real, last_lng real, last_alt_m real, last_at integer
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
  moving     integer not null default 1,
  valid      integer not null default 1,
  primary key (session_id, seq)
);

create index if not exists track_points_session_idx on track_points (session_id, at);
```

## Constants

```ts
export const WARMUP_MS        = 15_000; // drop pre-settle fixes
export const MIN_MOVE_M       = 4;      // below this is jitter → drop entirely
export const ACC_WARN_M       = 30;     // widen the halo
export const ACC_DEGRADED_M   = 50;     // valid = 0, excluded from distance
export const MAX_SPEED_MS     = 8;      // above this → valid = 0 (multipath)
export const STILL_SPEED_MS   = 0.5;    // below this → moving = 0
export const ALT_SMOOTH_N     = 5;      // median window
export const ASCENT_HYST_M    = 3;      // ignore smaller deltas
export const UI_POLL_MS       = 1_000;
```

Recording options for this scope — one profile, no tiering yet:

```ts
{
  accuracy: Location.Accuracy.Highest,             // iOS: Best, not nearest-ten-metres
  timeInterval: 3_000,
  distanceInterval: 5,                             // a switchback needs more than a chord
  deferredUpdatesInterval: 15_000,
  deferredUpdatesDistance: 20,
  showsBackgroundLocationIndicator: true,          // iOS
  activityType: Location.ActivityType.Fitness,     // iOS
  pausesUpdatesAutomatically: false,               // iOS — would stop a slow ascent
  foregroundService: {                             // Android
    notificationTitle: /* i18n */,
    notificationBody:  /* i18n */,
  },
}
```

---

## Build order

Stop at each checkpoint. Do not run ahead — several need a physical device.

### Phase 0 — native setup

```bash
npx expo install expo-task-manager
```

Add to `app.json` → `expo.plugins` (note: `expo-location` is not currently there):

```jsonc
[
  "expo-location",
  {
    "isAndroidBackgroundLocationEnabled": true,
    "isAndroidForegroundServiceEnabled": true,
    "isIosBackgroundLocationEnabled": true,
    "locationAlwaysAndWhenInUsePermission": "…",
    "locationWhenInUsePermission": "…"
  }
]
```

and `expo.ios.infoPlist`: `{ "UIBackgroundModes": ["location"] }`.

Permission strings go through `i18n/strings.ts` in both `en` and `zh`.

> **CHECKPOINT 0** — I run `npx expo prebuild --clean --platform android && npx expo run:android`.
> Verify: app boots, and a hardcoded test call to `startLocationUpdatesAsync` puts a
> persistent notification in the shade. Nothing else. Stop here and tell me.

### Phase 1 — storage layer

`lib/tracking/db.ts` — schema creation, `createSession`, `appendPoints`, `finishSession`,
`getOpenSession`, `getSessionStats`, `getPointsSince(sessionId, seq)`.
`lib/tracking/filter.ts` — the gate + classify logic, pure functions, no I/O.
`lib/tracking/stats.ts` — haversine, altitude smoothing, incremental accumulation.

> **CHECKPOINT 1** — a script or test that feeds 20,000 synthetic points through
> `appendPoints` and asserts (a) per-insert time stays flat, (b) a stationary sequence adds
> 0 m of distance, (c) a known synthetic climb produces the expected ascent within tolerance.
> Show me the numbers.

### Phase 2 — the background task

`lib/tracking/task.ts` — `TaskManager.defineTask(TRACK_TASK, …)` at module top level,
imported for side effects from `app/_layout.tsx`. Log-only first, then wire to `appendPoints`.

> **CHECKPOINT 2** — I walk outside with the screen off and the app backgrounded for 10
> minutes. Points must be in the DB afterwards. This is the one that actually proves the
> feature works.

### Phase 3 — the recorder hook

`lib/tracking/useTrackRecorder.ts` — the state machine from `FREEROAM_RECORDING_FLOW.md` §2,
the permission gates, start/stop, the 1 Hz poll behind `useFocusEffect`.

### Phase 4 — record screen

First extract the draggable sheet from `app/choosing.tsx` into
`components/ui/DraggableSheet.tsx` and make `choosing` consume it — **verify `choosing` still
behaves identically** before building anything new on it.

Then `app/(tabs)/freeroam.tsx` per `STRAVA_RECORD_PATTERN.md`: map + stats visible together,
sheet at peek/half/full, `HoldButton` for finish, accuracy halo on the puck, live line as a
MapLibre `ShapeSource` (decimated for display — never hold 20k points in React state).

### Phase 5 — recovery

Open-session check in `app/_layout.tsx` on mount, plus
`hasStartedLocationUpdatesAsync`. Sheet with Resume / Save what's here / Discard.

### Phase 6 — summary and save

Reads one session row. Name, save, or discard behind a two-step confirm.

---

## Conventions — enforced, not suggestions

- **Read the SDK 54 versioned docs before any Expo API.** `AGENTS.md` exists because the
  APIs have changed.
- **Never hardcode a colour, size, or radius.** Everything from `theme/` via `makeStyles`
  and `useColors()`. See `README.md` § Design system.
- **Type tokens, not raw `fontSize`.** `theme/typography.ts`. 12px is the floor.
- **All user-facing copy in `i18n/strings.ts`.** `en` is canonical; `zh` is typed against it,
  so a missing key is a compile error. Chinese is denser — don't assume string length.
- **Accessibility:** `accessibilityRole` + `accessibilityLabel` on anything interactive;
  `hitSlop` on anything under 44pt. Screen readers can't press-and-hold, so `HoldButton`
  carries its instruction in the label.
- **Don't invent data.** If a value isn't measured, omit the row rather than estimating it.
  Mark anything derived as derived.
- `npm run lint` and `npx tsc --noEmit` must pass before each checkpoint.
- Follow the existing comment style: explain *why*, especially where a choice looks odd.

---

## Out of scope — do not build

Route following / predefined tracks · 留守人 sharing · social feed · profile · auto-pause ·
power profiles beyond the single one above · audio cues · GPX export · Supabase sync ·
photos or waypoints · multi-day session handling.

Leave hooks where they'd land (`reference_track_id` exists; export can read `moving` runs),
but build none of it.

---

## Definition of done

I can open Freeroam with no signal, see myself on the map, press record, put the phone in a
pocket, walk for an hour, take it out, hold to finish, and see a correct distance and a drawn
line — and if the app is killed anywhere in the middle, the next launch offers me the track
back.
