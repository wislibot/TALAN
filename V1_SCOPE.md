# Talan v1 — assessment of the proposed scope

Reviewed against the current repo (Expo SDK 54, MapLibre, 202-trail FANCA feed, Supabase
trips schema) and against how AllTrails, Gaia GPS, Outmap, Komoot, Strava, and the two
Taiwanese incumbents actually build these surfaces.

---

## The short version

**The shape of the diagram is right. The contents of it are wrong, and the pivot behind it
is the part I'd argue hardest against.**

Three tabs — a map you can roam and record on, a feed, a profile — is the shape almost every
app in this category converges on. That part is fine.

But three things break:

1. **The columns hide a 10× cost difference.** "map scaffold" is days. "track record" is
   weeks. They sit as sibling bullets in the same box.
2. **A social feed at v1 with zero users is an empty room.** Of the four competitors you
   named, exactly one has a person-centred feed, and it built that feed *after* it had
   density — not as its v1.
3. **The pivot away from the safety loop trades your only defensible position for the least
   defensible one in the category.** You'd be launching "Strava for Taiwan hiking" into a
   market where 健行筆記 (4.8★, 13k+ reviews, #3 in TW Sports) and Hikingbook (4.7★, 15k+
   reviews) already own the trail database, the offline maps, and the community — and where
   Strava itself is a free download.

My recommendation isn't "don't do this." It's: **keep the three-tab skeleton, re-cut what
goes in it, and keep the 留守人 loop as the *reason* to record rather than deleting it.**
Recording a track and telling someone where you are are the same GPS stream. You get the
differentiator for close to free.

---

## What the diagram gets right

- **Three tabs, not five.** The repo currently ships Home / Trips / Camera / Learn /
  Profile, and Camera + Learn are stubs. Cutting to three is a real improvement and deletes
  dead weight.
- **Map-first.** Gaia GPS's 2023 redesign made the map the app and pushed everything else
  into controls layered on it — recording lives behind a red circle top-left and a "Trip"
  button at the bottom, not behind a tab. Map-first is the correct instinct for an app used
  outdoors with one hand.
- **Profile = your activities + your info.** That's exactly what it is everywhere. It's
  cheap, and correctly scoped.
- **Predefined track and free roam listed side by side.** This is the genuinely good idea in
  the diagram, and nobody in the category handles it cleanly (see below).

---

## Four structural problems

### 1. "Freeroam" bundles four items with wildly different costs

| Item | Real cost | Why |
| --- | --- | --- |
| map scaffold | ~days | Already largely done — MapLibre is wired, offline caching exists |
| user localization | ~days | `expo-location` foreground permissions, a puck, a recenter button |
| **track record** | **~3–4 weeks** | Background service, crash recovery, battery tiering, save/discard flow |
| predefined track | ~1–2 weeks | Route-following, off-route detection, GPX import |

Listing these as four bullets in one box will cause the schedule to be wrong by a factor of
three. `track record` is not a feature, it's a state machine with a hostile OS on the other
side of it.

### 2. Recording is the hardest surface in the app, and it's one bullet

Strava rebuilt its Record screen from scratch in July 2025 — a company sixteen years into
this problem. Their stated reason: their 2024 Year in Sport data showed **nearly three out
of four athletes press Record in the app** rather than using a watch. Recording *is* the
product for most users; it's not a supporting feature.

What "track record" actually decomposes into:

- Permission ladder (foreground → background/Always; Android 14+ needs
  `FOREGROUND_SERVICE_LOCATION`)
- A foreground service with a persistent notification, or Android kills you
- Points written to SQLite *as they arrive*, not held in memory — Expo's own docs state
  background location **stops if the user terminates the app**, and Android will not restart
  it
- Crash/kill recovery: on launch, detect an unfinished recording and offer resume-or-save
- Auto-pause (Strava does this GPS- or accelerometer-based, or server-side after upload)
- Accuracy/battery tiering via `deferredUpdatesDistance` / `deferredUpdatesInterval`
- Save screen: name, sport type, photos, privacy, discard

### 3. "friends activity" lists an output with none of its inputs

The diagram says *friends activity*. To render one row of that you need, none of which is on
the diagram:

- Real accounts (the repo currently has anonymous Supabase auth and a `profiles` table that
  is RLS-locked to `auth.uid() = id`)
- User search / discovery — how does anyone find anyone?
- A follow or friend request model, and an accept flow if it's symmetric
- A privacy model (public / followers / private) with a sane default
- Activity visibility rules — and the current schema is *architecturally opposed* to this.
  Every policy in `0001_trips.sql` reads `"private to their owner"`, and `0002` revokes anon
  table access entirely. A feed needs rows readable by people who don't own them. That's a
  new `activities` table, a `follows` table, a visibility enum, and a different RLS shape.

That's roughly four screens and a schema rewrite hiding behind two words.

### 4. The feed has no content on day one, and no mechanism to get any

This is the classic cold start. The relevant reference point is **Strava's own v1 in 2009**:
a *web* platform where cyclists uploaded rides, and a segment leaderboard covering a handful
of routes in Vermont and California. No mobile recording. No feed. The founders got a few
dozen densely-connected riders competing on the same climbs — Andrew Chen's "local network
saturation" — and the feed came later, once there was something to put in it.

Meanwhile, three of your four named competitors **still don't have a person-centred feed**:

- **AllTrails** — reviews, photos, and condition reports attached to **trails**, not to
  people. 90M+ registered users and no Strava-style feed.
- **Komoot** — Highlights and community routes with ratings, photos and tips. Attached to
  **places**. No feed.
- **Outmap** — a library with shareable routes and waypoints. No social layer at all.
- **Gaia GPS** — sharing is a link you send. No feed.

The pattern is unambiguous: **in the outdoors category, content attaches to places, not to
people.** Strava is the exception, and Strava is a fitness app where the same 40-minute loop
is repeated 200 times a year. Hiking is not that. A Taiwanese hiker does 嘉明湖 once.

---

## How the competitors actually do these three columns

### Freeroam / recording

| App | Where recording lives | Free roam vs. following a route |
| --- | --- | --- |
| **Strava** | `Record` in the bottom tab bar — a first-class destination | Free roam by default. Route following exists but is secondary; segments are the on-route layer |
| **AllTrails** | `Navigate` on a trail — recording is framed as *doing this trail* | Route-first. Off-route is a failure state: wrong-turn alerts are a **Plus** feature |
| **Gaia GPS** | Red circle top-left of the map, plus a bottom "Trip" bar showing live stats | Free roam is the default posture — built for off-trail |
| **Komoot** | Start navigation on a planned Tour | Route-first; free recording is possible but not the pitch |
| **Outmap** | Plan on laptop → sync to phone | Plan-first |
| **Hikingbook** | Record with GPS + altitude, multi-day support, Apple Watch | Both; route-deviation **voice** alerts |
| **健行筆記** | Record track, import GPX, display your track and an imported track *simultaneously* | Both — and the simultaneous display is the smart bit |

**The insight worth stealing:** 健行筆記 shows your live track and the reference track *on the
same map at once*, so verification is visual rather than a wrong-turn alarm. That single
behaviour collapses your "track record" and "predefined track" bullets into one coherent
screen instead of two modes — and it's free, unlike AllTrails' wrong-turn alerts.

**The other insight:** Strava's 2025 redesign put **map and stats on screen simultaneously**
because forcing users to switch was the top complaint. Design for that from the start —
don't build a map view and a stats view.

### Social feed

| App | What the "feed" actually is |
| --- | --- |
| **Strava** | Person-centred feed, kudos, comments, clubs, segment leaderboards, challenges |
| **AllTrails** | Trail-centred: reviews, star ratings, photos, current-condition reports |
| **Komoot** | Place-centred: Highlights with tips, photos, ratings |
| **Trailforks** | Trail reports (mud, downed trees, closures), moderated by local associations |
| **健行筆記** | Route database with user-generated content, themed challenges with **badges** |

Two observations:

1. **The condition report is the killer feature in hiking, not the kudos.** "崩塌 at 3.2K, rope
   in place" is worth more than a heart icon. And critically, a condition report is
   **valuable at n=1** — one user posting helps the next user. A friend feed is worth zero
   until you have a friend graph.
2. **Badges and themed challenges are how 健行筆記 drives return visits**, not a feed. It's
   cheaper to build and it works without a network.

### Profile

Universally: avatar, name, bio, aggregate stats (total distance / elevation / activity
count), and a list of your activities. Strava adds followers/following and achievements. The
diagram's "user's activities + user's info" is correct and complete.

Worth noting: **Profile is not a third pillar, it's a view over the same data as the feed.**
Which is good news — build the activity list component once, use it in both.

---

## The Taiwan reality check

This is the part I most want you to sit with, given you're aiming at real users here.

| | 健行筆記 | Hikingbook | Talan v1 as drawn |
| --- | --- | --- | --- |
| Rating | 4.8★ / 13k+ reviews, #3 TW Sports | 4.7★ / 15k+ reviews | — |
| Offline maps | 5 types, incl. 魯地圖, 經建三版 | Global offline, TWD67 / TWD97 / WGS84 | OpenFreeMap/OSM only |
| Track record | Yes | Yes, multi-day, Apple Watch | Proposed |
| GPX import | Yes | Yes | Not in v1 |
| Community | Route DB + badges + themed events | Cloud backup, 3D flyover sharing | Proposed |
| Safety | — | Live-share to contacts, deviation voice alerts | **Being removed** |
| Price | Free | Free + Pro NT$225/mo, NT$1,560/yr | — |

**Record + feed + profile puts you in a straight fight with both of them on the features
they've had for years, with none of the things they've accumulated** — the map layers
Taiwanese hikers specifically want (魯地圖, 經建三版), TWD67/TWD97 coordinate reporting,
multi-day support, GPX import, and a decade of user-contributed route data.

Now look at what the repo already has that they don't:

- **202 real trails from the FANCA open-data feed**, bundled and working with no network
- **A discipline about not inventing data** — no estimated walking times, no fake figures
- **An offline-first architecture where nothing blocks on a network read**
- **A 留守人 schema that is genuinely different from live-share.** `get_shared_trip` computes
  `is_overdue` **server-side**, because — as the migration comment says — "the phone that
  would report it is, in the case that matters, the one out of contact." The contact holds a
  revocable token and needs no account. Hikingbook's live-share requires the hiker to have
  signal. Yours works precisely when they don't.
- **溯溪 as a first-class activity** — nobody serves river tracing

That last cluster is the moat. 留守人 is a real Taiwanese practice with a real failure mode
attached to it, and the mountain rescue statistics behind it are a genuine reason to open an
app. "Log your hike and see your friends' hikes" is not.

**You already built the hard, differentiated thing. The diagram proposes deleting it and
building the easy, commoditised thing.**

---

## Recommended v1 re-cut

Same three columns. Different contents.

| | **Freeroam** | **Feed** | **Profile** |
| --- | --- | --- | --- |
| **v1** | • map scaffold *(mostly done)*<br>• user localization<br>• **track record** (single-player, offline-first)<br>• reference track overlaid on live track<br>• save / discard activity | • **trail-centred**, not friend-centred<br>• condition reports + photos on a trail<br>• recent activity on this trail<br>• *no friend graph* | • your activities<br>• your info<br>• aggregate stats |
| **v1.5** | • GPX import<br>• off-route indication<br>• waypoints / photo pins | • follow people<br>• person-centred feed<br>• kudos / comments | • followers / following<br>• badges |
| **v2** | • route planning<br>• multi-day / segmented recording | • clubs, themed challenges | • achievements |

### The three changes that matter

**1. Merge "track record" and "predefined track" into one screen.**
Not two modes. One map, your live track in one colour, the reference track in another,
both drawn at once — the 健行筆記 pattern. "Free roam" is simply the case where no reference
track is loaded. This removes a mode switch, a settings decision, and about a week of work.

**2. Make the feed trail-centred, not friend-centred.**
The unit is a trail page, not a person's post. Content on it: condition reports, photos,
recent activity. This is the AllTrails / Komoot / Trailforks model and it is the *only* one
of the four that works at n=1 — the first user to report 崩塌 at 3.2K helps the second user,
with no social graph in between. You already have 202 trails to hang it on, so the feed is
never empty. Add the friend graph in v1.5 when there's something to follow.

**3. Keep the 留守人 loop — but re-frame it as an output of recording, not a separate wizard.**
Right now it's a four-step wizard (route → contact → download → confirm) users do *before*
leaving. That's friction. Instead: pressing Record asks once, "tell someone?" — pick a
contact, get a share link, done. The recording you're already doing becomes the check-in
stream. `trip_checkins` already accepts nullable coordinates and `get_shared_trip` already
computes overdue. **The schema for this is already written.** You'd be deleting working code
to build something less differentiated.

---

## Build order against this codebase

**Phase 0 — clear the deck (~2 days)**

- Delete the `camera` and `learn` tab stubs; cut the tab bar to three
- Decide the fate of `app/trip/*` — I'd argue: keep, simplify to a one-tap "tell someone"
  sheet launched from the record flow, don't delete
- Finish the trail picker's map backdrop (README notes it's still a drawn placeholder)

**Phase 1 — recording (~3 weeks, the real work)**

Concrete gaps in the current repo:

- **`expo-task-manager` is not in `package.json`.** It's mandatory for
  `Location.startLocationUpdatesAsync`. Add it.
- **`app.json` needs the `expo-location` config plugin** with
  `isAndroidBackgroundLocationEnabled`, `isAndroidForegroundServiceEnabled`, and
  `isIosBackgroundLocationEnabled`; iOS needs `UIBackgroundModes: ["location"]`. This is a
  native change → a fresh `prebuild` + `run:android`.
- **Write points to `expo-sqlite` on arrival, never buffer in memory.** Expo's docs are
  explicit that background location stops on app termination and Android won't restart it.
- **Recovery on launch:** an unfinished recording row means offer resume-or-save. This is
  the single most-complained-about failure in Strava's own community forums.
- **Battery tiering is a hard requirement here, not a nice-to-have.** Taiwan's flagship
  routes (嘉明湖, 奇萊主北, 南湖) are 2–4 days off-grid; continuous high-accuracy GPS drains a
  phone in 8–12 hours. Use `deferredUpdatesDistance` / `deferredUpdatesInterval`, and drop
  accuracy when the user is stationary. Hikingbook ships an explicit battery warning —
  match that honesty.
- **溯溪 will produce garbage tracks.** Narrow gorges, wet phone, multipath reflection. Either
  detect and flag low-confidence segments, or accept it and say so in the UI. Don't silently
  draw a track that jumps across a ridge.
- **Map + stats on one screen** from day one (Strava's 2025 lesson).

**Phase 2 — trail pages & condition reports (~2 weeks)**

- New Supabase tables: `activities` (mirroring the `trail` jsonb-snapshot pattern already
  used in `trips` — that decision was right, carry it forward), `trail_reports`
- **New RLS shape:** the existing `"private to their owner"` policies don't generalise. You
  need a `visibility` column and policies that permit reading rows you don't own. Write it
  as `0003_*.sql`; don't edit `0001`.
- Real accounts. Anonymous auth doesn't survive contact with a feed.

**Phase 3 — profile (~4 days)**

Reuse the Phase 2 activity list component filtered to `user_id = me`. Aggregate stats.

**Phase 4 — the 留守人 sheet (~3 days)**

Mostly already built. Re-entry point, not new machinery.

---

## What I'd watch

If the goal is real users in Taiwan, these are the numbers that tell you whether the pivot
was right:

- **% of installs that complete one recording.** If this is under ~40%, the recording flow
  is broken and nothing downstream matters.
- **Recordings per user in the first 30 days.** Hiking is low-frequency by nature; if this
  is ~1.0 you don't have a habit, and a feed will not create one.
- **Condition reports written per 100 recordings.** This is the feed's actual health metric.
- **% of recordings with a 留守人 attached.** If it's high, the pivot was wrong and safety is
  the product. If it's near zero, I'm wrong and you should cut it.

---

## Sources

- [Strava — Business Breakdown & Founding Story, Contrary Research](https://research.contrary.com/company/strava)
- [Strava Launches Redesigned Record Experience](https://press.strava.com/articles/strava-launches-redesigned-record-experience)
- [Recording an Activity — Strava Help Center](https://support.strava.com/en-us/articles/15402137-recording-an-activity)
- [How Strava Drives Retention — Trophy](https://trophy.so/blog/strava-gamification-case-study)
- [Benefits of AllTrails premium membership — AllTrails Help](https://support.alltrails.com/hc/en-us/articles/37200882853140-The-benefits-of-AllTrails-premium-membership)
- [Meet the Redesigned Gaia GPS](https://blog.gaiagps.com/ux-updates-2023/)
- [Outmap — The Ultimate Mountain Toolkit](https://outmap.pro/)
- [Comparison of Strava, Trailforks, AllTrails and Komoot — Grokipedia](https://grokipedia.com/page/Comparison_of_Strava_Trailforks_AllTrails_and_Komoot) *(aggregated; user counts unverified against primary sources)*
- [Hikingbook — App Store TW](https://apps.apple.com/tw/app/hikingbook-登山健行-跑步-單車-安全探索戶外/id1067838748)
- [健行筆記 — App Store TW](https://apps.apple.com/tw/app/健行筆記/id1342475719)
- [How to solve the cold-start problem for social products — Andrew Chen](https://andrewchen.com/how-to-solve-the-cold-start-problem-for-social-products/)
- [Expo SDK 54 — Location](https://docs.expo.dev/versions/v54.0.0/sdk/location/)
