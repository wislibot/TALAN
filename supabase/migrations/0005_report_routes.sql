-- Talan — shared GPS routes, and reports that came from a freeroam recording.
--
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Written to be re-runnable, so a second run is harmless.
--
-- 0004 assumed every report came out of a planned trip: `trail` was `not null` because a
-- trip always has one. Freeroam has no trail — that is the point of it — so a report can
-- now identify its place by name instead, and can carry the line the recorder actually
-- drew.
--
-- The line is the sensitive part. A recorded track begins where somebody parked or
-- slept, and publishing raw geometry publishes that. Trimming happens ON THE DEVICE
-- before upload — see `lib/tracking/simplify.ts` — so the untrimmed line never reaches
-- this database at all. `trimmed_m` records how much was cut, only so the map can say
-- the ends are hidden rather than implying the walk began mid-slope.

-- ── trip_reports gains a freeroam shape ─────────────────────────────────────

-- A freeroam recording has no trail. `trail` stays for trip reports and becomes
-- optional for the rest.
alter table public.trip_reports alter column trail drop not null;

-- Where it was, when there is no trail to name it. Resolved on the device by reverse
-- geocoding the first fix, and editable by the author before publishing — a geocoder
-- knows the administrative name, not what the locals call the place.
alter table public.trip_reports add column if not exists place text;

-- Measured, unlike anything a trip report could claim. These come from the device's own
-- `track_sessions` row: the recorder computed them from accepted fixes, so they are what
-- somebody walked rather than what a trail catalogue advertises.
alter table public.trip_reports add column if not exists distance_m real;
alter table public.trip_reports add column if not exists ascent_m   real;
alter table public.trip_reports add column if not exists moving_ms  bigint;

-- Lets the feed badge a post as route-backed without fetching the geometry. Denormalised
-- on purpose: the alternative is an exists() subquery on every row of every page.
alter table public.trip_reports add column if not exists has_route boolean not null default false;

-- The device's own session id. Not a foreign key — `track_sessions` is local SQLite and
-- never syncs — but unique per author, so tapping publish twice cannot produce two posts
-- about one walk.
alter table public.trip_reports add column if not exists local_session_id text;
create unique index if not exists trip_reports_session_uniq
  on public.trip_reports (user_id, local_session_id)
  where local_session_id is not null;

-- ── report_routes ───────────────────────────────────────────────────────────
--
-- A table rather than a column on `trip_reports`, and that is a size decision. A
-- four-hour walk is roughly 5,000 raw fixes; simplified to ~500 that is ~12 KB of JSON.
-- As a column, one 20-row feed page would carry a quarter of a megabyte of geometry
-- before anybody tapped a single post. Here it is fetched when a post is opened.

create table if not exists public.report_routes (
  report_id   uuid primary key references public.trip_reports on delete cascade,
  -- [[lng, lat], …]. Douglas–Peucker simplified, already trimmed at both ends.
  coords      jsonb   not null,
  point_count integer not null,
  distance_m  real,
  ascent_m    real,
  -- Metres removed from EACH end before upload. 0 means the author turned trimming off.
  trimmed_m   integer not null default 0,
  created_at  timestamptz not null default now()
);

alter table public.report_routes enable row level security;

-- Same shape as `trip_reports`, because a route is part of a report and the two must not
-- be able to disagree about who may see it.
drop policy if exists "routes are readable by signed-in users" on public.report_routes;
create policy "routes are readable by signed-in users"
  on public.report_routes for select
  to authenticated
  using (true);

-- Ownership is checked through the report rather than duplicated onto this table: one
-- fact in one place, so a report and its line can never end up with different owners.
drop policy if exists "authors attach routes to their own reports" on public.report_routes;
create policy "authors attach routes to their own reports"
  on public.report_routes for insert
  to authenticated
  with check (
    exists (
      select 1 from public.trip_reports r
       where r.id = report_id and r.user_id = (select auth.uid())
    )
  );

drop policy if exists "authors delete their own routes" on public.report_routes;
create policy "authors delete their own routes"
  on public.report_routes for delete
  to authenticated
  using (
    exists (
      select 1 from public.trip_reports r
       where r.id = report_id and r.user_id = (select auth.uid())
    )
  );

-- RESTRICTIVE, for the same reason 0004 needed one: permissive policies are OR-ed, so a
-- permissive version of this would widen access rather than narrow it. It also cannot
-- stand alone — with no permissive INSERT policy beside it, nothing could ever insert.
drop policy if exists "only permanent accounts publish routes" on public.report_routes;
create policy "only permanent accounts publish routes"
  on public.report_routes as restrictive for insert
  to authenticated
  with check ((select (auth.jwt() ->> 'is_anonymous')::boolean) is false);

-- ── saved_routes ────────────────────────────────────────────────────────────
--
-- Somebody else's line, kept so it can be followed later.
--
-- A SNAPSHOT of the coordinates, not a reference to `report_routes`. Somebody standing
-- at a trailhead intending to follow this must not discover it vanished because its
-- author deleted the post last week. `source_report_id` is kept for attribution only,
-- and goes null rather than cascading for exactly the same reason.

create table if not exists public.saved_routes (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users on delete cascade,
  source_report_id uuid references public.trip_reports(id) on delete set null,
  name             text not null,
  coords           jsonb   not null,
  point_count      integer not null,
  distance_m       real,
  ascent_m         real,
  created_at       timestamptz not null default now()
);
create index if not exists saved_routes_user_idx on public.saved_routes (user_id, created_at desc);

alter table public.saved_routes enable row level security;

-- Private, unlike everything else in this file. What you intend to walk next is not
-- community information — it is a plan, and plans belong to the person making them.
-- Owner-only for every verb, the same shape as `trips` and `saved_trails`.
drop policy if exists "saved routes are private to their owner" on public.saved_routes;
create policy "saved routes are private to their owner"
  on public.saved_routes for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Saving is not publishing — it creates nothing anybody else can see — so there is
-- deliberately no `is_anonymous` gate here. An anonymous user may keep routes.

-- ── grants ──────────────────────────────────────────────────────────────────
revoke all on public.report_routes from anon;
revoke all on public.saved_routes  from anon;
revoke all on public.report_routes from authenticated;
revoke all on public.saved_routes  from authenticated;

-- No UPDATE on report_routes: a published line is replaced by retracting the report, not
-- edited underneath the people who already saved it.
grant select, insert, delete         on public.report_routes to authenticated;
grant select, insert, update, delete on public.saved_routes  to authenticated;
