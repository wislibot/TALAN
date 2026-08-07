-- Take back what Postgres/Supabase hand out by default.
--
-- New tables in `public` come with full privileges for both `anon` and
-- `authenticated` — including TRUNCATE and REFERENCES — regardless of what the
-- migration that created them granted. 0001 added its own GRANTs on the
-- assumption it was opening a door; it was actually closing one that was already
-- wide open.
--
-- RLS already denies every row to `anon`, because no policy targets that role.
-- But that means an anonymous INSERT is prevented only by a policy *not
-- existing*, which is a guarantee that quietly disappears the day someone adds a
-- permissive one. Revoking is the durable version of the same statement, and
-- `anon` needs none of it: the only thing an unauthenticated caller is meant to
-- reach is get_shared_trip().
--
-- Note that the app's own users are `authenticated` even when signed in
-- anonymously — anonymous sign-in issues a real session carrying that role — so
-- none of this affects the client.

revoke all on public.profiles      from anon;
revoke all on public.trips         from anon;
revoke all on public.trip_checkins from anon;
revoke all on public.trip_shares   from anon;

-- Trim `authenticated` to the verbs actually used. TRUNCATE, REFERENCES and
-- TRIGGER are schema-owner operations that a client has no business holding.
revoke all on public.profiles      from authenticated;
revoke all on public.trips         from authenticated;
revoke all on public.trip_checkins from authenticated;
revoke all on public.trip_shares   from authenticated;

grant select, insert, update, delete on public.profiles      to authenticated;
grant select, insert, update, delete on public.trips         to authenticated;
grant select, insert, update, delete on public.trip_checkins to authenticated;
grant select, insert, update, delete on public.trip_shares   to authenticated;

-- A trigger function is not an API. Postgres grants EXECUTE to PUBLIC on every
-- new function, so this one was callable over REST; it errors outside a trigger
-- context, but there is no reason to leave it reachable.
revoke all on function public.touch_updated_at() from public, anon, authenticated;

-- Future tables in this schema should not repeat the mistake.
alter default privileges in schema public revoke all on tables from anon;
