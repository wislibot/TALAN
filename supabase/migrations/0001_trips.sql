-- Talan — trips, check-ins, and the stay-behind contact's share link.
--
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Written to be re-runnable, so a second run is harmless.
--
-- Shape of the thing: the phone owns the trip. Every table here mirrors state the
-- device already holds in local storage and can rebuild from it. Nothing in the app
-- blocks on a read from this database, because the app has to work three days from
-- the nearest signal. What the server adds is the part a phone in a rucksack
-- genuinely cannot do — be reachable by somebody at home.
--
-- Two conventions throughout, both from Supabase's own guidance:
--
--   • Policies say `to authenticated` and wrap the call as `(select auth.uid())`.
--     The subselect makes Postgres evaluate it once per query instead of once per
--     row; the `to` clause stops the policy being considered for `anon` at all.
--   • Every table gets an explicit GRANT. Depending on a project's Data API
--     settings, a table created in SQL is not necessarily reachable through the
--     REST API that supabase-js speaks — and that is a separate gate from RLS.
--     Without these, the client gets permission errors on tables whose policies
--     are perfectly correct.

-- ── profiles ────────────────────────────────────────────────────────────────
-- One row per auth user, including anonymous ones. Exists so a trip can carry a
-- name for the contact to see without the client sending it on every trip row.

create table if not exists public.profiles (
  id           uuid primary key references auth.users on delete cascade,
  display_name text,
  created_at   timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles are private to their owner" on public.profiles;
create policy "profiles are private to their owner"
  on public.profiles for all
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

grant select, insert, update, delete on public.profiles to authenticated;

-- ── trips ───────────────────────────────────────────────────────────────────
-- `local_id` is the id the device generated. It is what makes sync idempotent:
-- the client upserts on (user_id, local_id), so a push retried after a dropped
-- connection updates the row it already created instead of duplicating the trip.
--
-- `trail` is a jsonb snapshot rather than a foreign key. The trail feed is bundled
-- with the app and can change between releases; a trip must still describe the
-- route it was actually planned for years later, and a rescue coordinator reading
-- a five-year-old trip should see the geometry as it was published then.

create table if not exists public.trips (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users on delete cascade,
  local_id         text not null,

  trail            jsonb not null,
  trip_name        text,
  trusted_contact  text,

  -- The wall-clock strings the app authored, kept verbatim so a round trip
  -- through the server cannot alter what the user typed.
  start_text       text,
  return_text      text,
  -- The same two moments as instants, which is what anything server-side has to
  -- reason about. Derived on the client, because only the client knows the
  -- timezone the trip was planned in.
  start_at         timestamptz,
  return_at        timestamptz,

  grace_hours      integer not null default 3,
  extra_hours      integer not null default 0,
  status           text not null check (status in ('planned', 'active', 'completed')),
  check_in_count   integer not null default 0,
  last_check_in_at timestamptz,
  completed_at     timestamptz,

  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  unique (user_id, local_id)
);

-- Indexed on the column the policy filters by, so RLS is a lookup, not a scan.
create index if not exists trips_user_status_idx on public.trips (user_id, status);

alter table public.trips enable row level security;

drop policy if exists "trips are private to their owner" on public.trips;
create policy "trips are private to their owner"
  on public.trips for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.trips to authenticated;

-- ── trip_checkins ───────────────────────────────────────────────────────────
-- Append-only. `trips.last_check_in_at` is the fast answer; this is the history,
-- and history is what tells a search party the direction of travel.
--
-- Coordinates are nullable on purpose: a check-in with no GPS fix is still a
-- check-in — the person pressed the button, which is the signal that matters —
-- and recording a placeholder position would be worse than recording none.

create table if not exists public.trip_checkins (
  id             uuid primary key default gen_random_uuid(),
  trip_id        uuid not null references public.trips on delete cascade,
  user_id        uuid not null references auth.users on delete cascade,
  local_id       text not null,
  checked_in_at  timestamptz not null,
  lat            double precision,
  lng            double precision,
  accuracy_m     double precision,
  altitude_m     double precision,
  created_at     timestamptz not null default now(),

  unique (trip_id, local_id)
);

create index if not exists trip_checkins_trip_idx
  on public.trip_checkins (trip_id, checked_in_at desc);
create index if not exists trip_checkins_user_idx
  on public.trip_checkins (user_id);

alter table public.trip_checkins enable row level security;

drop policy if exists "check-ins are private to their owner" on public.trip_checkins;
create policy "check-ins are private to their owner"
  on public.trip_checkins for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.trip_checkins to authenticated;

-- ── trip_shares ─────────────────────────────────────────────────────────────
-- The 留守人's link. A UUID token is 122 bits of entropy — not guessable — and the
-- share is revocable, because the person who shared it may want it to stop being
-- true once they are home.

create table if not exists public.trip_shares (
  token      uuid primary key default gen_random_uuid(),
  trip_id    uuid not null references public.trips on delete cascade,
  user_id    uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,

  unique (trip_id)
);

create index if not exists trip_shares_user_idx on public.trip_shares (user_id);

alter table public.trip_shares enable row level security;

drop policy if exists "shares are managed by their owner" on public.trip_shares;
create policy "shares are managed by their owner"
  on public.trip_shares for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.trip_shares to authenticated;

-- ── the public read path ────────────────────────────────────────────────────
-- The contact holds a token, not an account, so RLS alone cannot let them read
-- the trip. This function runs as its owner and is the ONLY way an unauthenticated
-- caller reaches trip data.
--
-- SECURITY DEFINER bypasses RLS, which is exactly why it is used sparingly and
-- deliberately. The usual mitigation — check auth.uid() inside the body — does not
-- apply, because the entire point is a caller who has no account. What guards it
-- instead: the token is a 122-bit UUID, revocation is honoured here rather than in
-- the client, `search_path` is pinned empty so no schema can be shadowed, and the
-- projection is narrow.
--
-- Note what is NOT returned. `trusted_contact` is a third party's name and phone
-- number and is not the share recipient's to read. `user_id` is absent too, since
-- it would let two shared links be correlated as the same person.

create or replace function public.get_shared_trip(share_token uuid)
returns table (
  trip_name        text,
  trail_name       text,
  trail            jsonb,
  status           text,
  start_text       text,
  return_text      text,
  return_at        timestamptz,
  grace_hours      integer,
  extra_hours      integer,
  check_in_count   integer,
  last_check_in_at timestamptz,
  completed_at     timestamptz,
  is_overdue       boolean,
  last_lat         double precision,
  last_lng         double precision,
  last_fix_at      timestamptz
)
language sql
security definer
set search_path = ''
stable
as $$
  select
    t.trip_name,
    t.trail ->> 'name' as trail_name,
    t.trail,
    t.status,
    t.start_text,
    t.return_text,
    t.return_at,
    t.grace_hours,
    t.extra_hours,
    t.check_in_count,
    t.last_check_in_at,
    t.completed_at,
    -- Overdue is computed here rather than trusted from the client: the phone
    -- that would report it is, in the case that matters, the one out of contact.
    (
      t.status = 'active'
      and t.return_at is not null
      and now() > t.return_at
                  + make_interval(hours => t.extra_hours)
                  + make_interval(hours => t.grace_hours)
    ) as is_overdue,
    c.lat  as last_lat,
    c.lng  as last_lng,
    c.checked_in_at as last_fix_at
  from public.trips t
  join public.trip_shares s on s.trip_id = t.id
  left join lateral (
    select lat, lng, checked_in_at
    from public.trip_checkins
    where trip_id = t.id and lat is not null
    order by checked_in_at desc
    limit 1
  ) c on true
  where s.token = share_token
    and s.revoked_at is null;
$$;

-- Postgres grants EXECUTE to PUBLIC on every new function, so the revoke is the
-- part that matters: it takes the default away before the intended roles get it.
revoke all on function public.get_shared_trip(uuid) from public;
grant execute on function public.get_shared_trip(uuid) to anon, authenticated;

-- ── updated_at ──────────────────────────────────────────────────────────────
-- Maintained server-side so it reflects when the row actually changed here, not
-- what a device with a wrong clock claimed. Clock drift is normal on a phone that
-- has been off-network for days.

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trips_touch_updated_at on public.trips;
create trigger trips_touch_updated_at
  before update on public.trips
  for each row execute function public.touch_updated_at();
