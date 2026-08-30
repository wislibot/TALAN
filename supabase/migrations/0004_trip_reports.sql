-- Talan — trail-condition reports, and the first thing in this project anyone but its
-- owner can read.
--
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Written to be re-runnable, so a second run is harmless.
--
-- Every other table here is owner-only: 0001 gave each one `to authenticated` plus
-- `(select auth.uid()) = user_id`, and 0002 took back the privileges Postgres hands out
-- by default. A feed breaks that shape on purpose, and this file is where the project
-- stops being single-player. Read the policies below carefully — they are the only thing
-- standing between "a report" and "somebody's movements".
--
-- Two rules shape the design:
--
--   READING is a safety feature. Conditions on a trail are exactly what an anonymous
--   user opening the app for the first time needs, so reading requires a session but not
--   an account.
--
--   PUBLISHING is not. It attaches a name to a claim other people will plan around, and
--   an anonymous user has no recoverable identity to attach — nothing to appeal to, and
--   nothing to moderate. So writing requires a permanent account, enforced by the
--   restrictive policy below rather than by the client asking nicely.

-- ── trip_reports ────────────────────────────────────────────────────────────
-- Authored, never derived. Generating these from completed trips would publish where
-- people have been without their asking, on an app whose whole premise is that it knows.

create table if not exists public.trip_reports (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users on delete cascade,

  -- `on delete set null`, deliberately not cascade. A report is a warning other parties
  -- may be relying on; deleting the private trip behind it must not silently retract it.
  trip_id     uuid references public.trips(id) on delete set null,

  -- Forestry Agency TrailID, so reports can be found by trail rather than only by time.
  trail_id    text,

  -- A snapshot, exactly as `trips.trail` is one. The trail catalogue ships inside the
  -- app bundle, so a trail can leave the feed between releases; a report that rendered
  -- yesterday has to still render tomorrow.
  trail       jsonb not null,

  title       text not null,
  body        text,
  -- Conditions worth passing on: water, hazards, closures. The reason to open a feed
  -- about trails at all.
  heads_up    text,

  -- Only what the server can actually vouch for. Distance and ascent live in the
  -- device's own SQLite and never sync, and nothing links a recorded track to a trip
  -- yet, so a report does not claim them. A trail's *published* length shown as though
  -- it were measured would be worse than showing nothing.
  check_ins   integer not null default 0,
  safe        boolean not null default false,
  out_ms      bigint,

  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- The feed's only ordering, and its pagination cursor.
create index if not exists trip_reports_created_at_idx on public.trip_reports (created_at desc);
-- "What has anyone said about this trail lately."
create index if not exists trip_reports_trail_id_idx on public.trip_reports (trail_id);
-- The "Mine" tab.
create index if not exists trip_reports_user_id_idx on public.trip_reports (user_id, created_at desc);

alter table public.trip_reports enable row level security;

drop policy if exists "reports are readable by signed-in users" on public.trip_reports;
create policy "reports are readable by signed-in users"
  on public.trip_reports for select
  to authenticated
  using (true);

drop policy if exists "authors write their own reports" on public.trip_reports;
create policy "authors write their own reports"
  on public.trip_reports for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "authors edit their own reports" on public.trip_reports;
create policy "authors edit their own reports"
  on public.trip_reports for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "authors delete their own reports" on public.trip_reports;
create policy "authors delete their own reports"
  on public.trip_reports for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- RESTRICTIVE, and that word is load-bearing. Permissive policies are OR-ed together, so
-- adding this as a permissive one would have *widened* who may insert rather than
-- narrowed it. Restrictive policies are AND-ed with the permissive set, which is what
-- makes this a gate. It cannot stand alone either: a restrictive policy with no
-- permissive policy beside it denies everything, so "authors write their own reports"
-- above is required for this to mean anything at all.
--
-- `is_anonymous` is a claim GoTrue puts in the JWT. It is not `user_metadata`, which is
-- user-editable and must never gate anything.
drop policy if exists "only permanent accounts publish reports" on public.trip_reports;
create policy "only permanent accounts publish reports"
  on public.trip_reports as restrictive for insert
  to authenticated
  with check ((select (auth.jwt() ->> 'is_anonymous')::boolean) is false);

-- ── report_useful ───────────────────────────────────────────────────────────
-- "Found useful" rather than a like: on a safety product the signal worth collecting is
-- whether a report helped somebody plan, not whether it was pretty.
--
-- A set, so the primary key IS the uniqueness rule — one person cannot mark one report
-- twice, and no application code has to remember that.

create table if not exists public.report_useful (
  report_id  uuid not null references public.trip_reports on delete cascade,
  user_id    uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (report_id, user_id)
);

alter table public.report_useful enable row level security;

drop policy if exists "useful marks are readable by signed-in users" on public.report_useful;
create policy "useful marks are readable by signed-in users"
  on public.report_useful for select
  to authenticated
  using (true);

drop policy if exists "people mark on their own behalf" on public.report_useful;
create policy "people mark on their own behalf"
  on public.report_useful for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "people unmark their own marks" on public.report_useful;
create policy "people unmark their own marks"
  on public.report_useful for delete
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "only permanent accounts mark useful" on public.report_useful;
create policy "only permanent accounts mark useful"
  on public.report_useful as restrictive for insert
  to authenticated
  with check ((select (auth.jwt() ->> 'is_anonymous')::boolean) is false);

-- ── profiles: display names become readable ─────────────────────────────────
--
-- 0001 made profiles owner-only, which was right when a profile was a private label on
-- your own trips. A feed has to resolve an author id into a name, so SELECT opens up.
--
-- ⚠ RLS is ROW-level, not column-level. This exposes EVERY column of `profiles` to every
-- signed-in user, not just `display_name`. That is safe today because the table holds
-- exactly `id`, `display_name`, `created_at` — nothing private has ever been put in it.
--
-- ANYTHING PRIVATE ADDED TO `profiles` LATER BELONGS IN A DIFFERENT TABLE. Adding a
-- column here is enough to turn this policy into a leak, and nothing will warn you.
--
-- INSERT/UPDATE/DELETE stay owner-only: 0001's "profiles are private to their owner"
-- policy is `for all`, so it still governs every write. This only adds a read path.
drop policy if exists "display names are readable by signed-in users" on public.profiles;
create policy "display names are readable by signed-in users"
  on public.profiles for select
  to authenticated
  using (true);

-- ── grants ──────────────────────────────────────────────────────────────────
-- 0002 revoked default table privileges from `anon` for future tables in this schema, so
-- the first two lines are belt and braces. They stay because a privilege you can read in
-- the migration is worth more than one you have to remember a previous file set.
revoke all on public.trip_reports  from anon;
revoke all on public.report_useful from anon;
revoke all on public.trip_reports  from authenticated;
revoke all on public.report_useful from authenticated;

-- Reports are editable by their author, so UPDATE is genuinely used here — unlike
-- saved_trails in 0003, where a bookmark is only ever added or removed.
grant select, insert, update, delete on public.trip_reports  to authenticated;
-- A mark is added or removed, never edited. No UPDATE.
grant select, insert, delete          on public.report_useful to authenticated;
