-- Talan — the trails somebody bookmarked.
--
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Written to be re-runnable, so a second run is harmless.
--
-- Until now the bookmark on a trail row was `useState(false)` — it forgot the
-- moment the screen unmounted, and the "Saved" list in search was a hardcoded
-- array in data/mock.ts. This is the real thing, and it follows the same shape as
-- everything else here: the phone owns the set, this table mirrors it, and the app
-- never blocks on reading it back.
--
-- Keyed on the Forestry Agency TrailID rather than a name. `Trail.trailId` is
-- optional in the app's own type — the mock rows have none — so the client only
-- ever offers the bookmark on a trail that carries one. Saving by name would
-- collide the day two trails share one, which in a feed of 202 routes is a matter
-- of time rather than bad luck.
--
-- No foreign key to a trails table, because there is no trails table: the catalogue
-- ships in the bundle (data/trails.ts) and is resolved on device by trailByFeedId().
-- A dangling id here is therefore possible and harmless — it resolves to nothing and
-- is skipped, which is the correct behaviour when a trail leaves the feed anyway.

create table if not exists public.saved_trails (
  user_id    uuid not null references auth.users on delete cascade,
  trail_id   text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, trail_id)
);

alter table public.saved_trails enable row level security;

-- Same two conventions as 0001: `to authenticated` so the policy is never even
-- considered for `anon`, and `(select auth.uid())` so it is evaluated once per
-- query rather than once per row.
drop policy if exists "saved trails are private to their owner" on public.saved_trails;
create policy "saved trails are private to their owner"
  on public.saved_trails for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 0002 already revoked default table privileges from `anon` for future tables in
-- this schema, so the first line is belt and braces rather than load-bearing. It
-- stays because a privilege you can read in the migration is worth more than one
-- you have to remember a previous file set.
revoke all on public.saved_trails from anon;
revoke all on public.saved_trails from authenticated;

-- No UPDATE. A bookmark is added or removed, never edited, and the client's push
-- upserts with ON CONFLICT DO NOTHING — which needs INSERT alone. Granting a verb
-- nothing calls is how a table ends up more writable than anyone intended.
grant select, insert, delete on public.saved_trails to authenticated;
